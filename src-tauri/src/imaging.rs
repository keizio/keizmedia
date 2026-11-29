use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;

use image::codecs::jpeg::JpegEncoder;
use image::codecs::png::{CompressionType, FilterType as PngFilterType, PngEncoder};
use image::imageops::FilterType;
use image::{DynamicImage, GenericImageView, ImageEncoder, Rgb, RgbImage};

use crate::error::{AppError, AppResult};
use crate::scan;
use crate::types::JobRequest;

#[derive(Debug)]
pub struct ImageOutcome {
    pub output: PathBuf,
    pub bytes: u64,
    pub width: u32,
    pub height: u32,
}

fn quality(req: &JobRequest) -> u8 {
    req.quality.unwrap_or(82).clamp(1, 100)
}

fn output_format(input: &Path, req: &JobRequest) -> &'static str {
    match req.format.as_str() {
        "jpeg" | "jpg" => "jpg",
        "png" => "png",
        "webp" => "webp",
        "avif" => "avif",
        _ => match input
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_lowercase()
            .as_str()
        {
            "png" => "png",
            "webp" => "webp",
            "avif" => "avif",
            "gif" | "bmp" | "tif" | "tiff" => "png",
            _ => "jpg",
        },
    }
}

fn decode_external(input: &Path) -> AppResult<DynamicImage> {
    let tmp = std::env::temp_dir().join(format!(".keizmedia-{}.png", uuid::Uuid::new_v4()));
    let sips = Command::new("sips")
        .args(["-s", "format", "png"])
        .arg(input)
        .arg("--out")
        .arg(&tmp)
        .output();
    let ok = sips.map(|o| o.status.success()).unwrap_or(false);
    if !ok {
        let _ = Command::new("ffmpeg")
            .arg("-y")
            .arg("-loglevel")
            .arg("error")
            .arg("-i")
            .arg(input)
            .arg("-frames:v")
            .arg("1")
            .arg(&tmp)
            .output();
    }
    let image = image::open(&tmp).map_err(|e| {
        AppError::new(
            "decode",
            format!(
                "Cannot decode {} (no HEIC/AVIF support from sips or ffmpeg): {e}",
                input.display()
            ),
        )
    });
    let _ = std::fs::remove_file(&tmp);
    image
}

fn load(input: &Path) -> AppResult<DynamicImage> {
    match image::open(input) {
        Ok(img) => Ok(img),
        Err(err) => {
            let ext = input
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("")
                .to_lowercase();
            if ext == "heic" || ext == "heif" || ext == "avif" {
                decode_external(input)
            } else {
                Err(AppError::from(err))
            }
        }
    }
}

fn scaled(iw: u32, ih: u32, req: &JobRequest) -> Option<(u32, u32)> {
    let max_w = req.width.unwrap_or(0).max(0) as f64;
    let max_h = req.height.unwrap_or(0) as f64;
    let ratio = match req.resize_mode.as_str() {
        "percent" => Some(req.percent.unwrap_or(100.0) / 100.0),
        "fit" | "" => {
            let r = match (max_w > 0.0, max_h > 0.0) {
                (true, true) => (max_w / iw as f64).min(max_h / ih as f64),
                (true, false) => max_w / iw as f64,
                (false, true) => max_h / ih as f64,
                (false, false) => 1.0,
            };
            Some(if req.allow_upscale { r } else { r.min(1.0) })
        }
        _ => None,
    }?;
    let w = (iw as f64 * ratio).round().max(1.0) as u32;
    let h = (ih as f64 * ratio).round().max(1.0) as u32;
    Some((w, h))
}

fn resize(img: DynamicImage, req: &JobRequest) -> DynamicImage {
    let (iw, ih) = img.dimensions();
    match req.resize_mode.as_str() {
        "none" => img,
        "exact" => {
            let (w, h) = (req.width.unwrap_or(iw), req.height.unwrap_or(ih));
            img.resize_exact(w.max(1), h.max(1), FilterType::Lanczos3)
        }
        "cover" => {
            let w = req.width.unwrap_or(iw).max(1);
            let h = req.height.unwrap_or(ih).max(1);
            img.resize_to_fill(w, h, FilterType::Lanczos3)
        }
        _ => match scaled(iw, ih, req) {
            Some((w, h)) => img.resize(w, h, FilterType::Lanczos3),
            None => img,
        },
    }
}

fn flatten_white(img: &DynamicImage) -> RgbImage {
    let rgba = img.to_rgba8();
    let (w, h) = rgba.dimensions();
    let mut out = RgbImage::new(w, h);
    for (x, y, px) in rgba.enumerate_pixels() {
        let a = px[3] as u16;
        let blend = |c: u8| ((c as u16 * a + 255 * (255 - a)) / 255) as u8;
        out.put_pixel(x, y, Rgb([blend(px[0]), blend(px[1]), blend(px[2])]));
    }
    out
}

fn resolve_output(
    input: &Path,
    dir: &Path,
    stem: &str,
    suffix: &str,
    ext: &str,
    overwrite: bool,
) -> AppResult<PathBuf> {
    let base = format!("{stem}{suffix}");
    let mut candidate = dir.join(format!("{base}.{ext}"));
    if candidate == input {
        candidate = dir.join(format!("{base}-out.{ext}"));
    }
    if overwrite || !candidate.exists() {
        return Ok(candidate);
    }
    for n in 2..10_000 {
        let next = dir.join(format!("{base}-{n}.{ext}"));
        if !next.exists() {
            return Ok(next);
        }
    }
    Err(AppError::io("Could not find a free output filename."))
}

fn write_png_temp(img: &DynamicImage, dir: &Path) -> AppResult<PathBuf> {
    let path = dir.join(format!(".keizmedia-{}.png", uuid::Uuid::new_v4()));
    let file = std::fs::File::create(&path)?;
    let mut writer = std::io::BufWriter::new(file);
    let rgba = img.to_rgba8();
    PngEncoder::new_with_quality(&mut writer, CompressionType::Fast, PngFilterType::NoFilter)
        .write_image(
            rgba.as_raw(),
            rgba.width(),
            rgba.height(),
            image::ExtendedColorType::Rgba8,
        )?;
    writer.flush()?;
    Ok(path)
}

fn encode(img: &DynamicImage, output: &Path, req: &JobRequest) -> AppResult<()> {
    if let Some(parent) = output.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let ext = output
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("jpg")
        .to_lowercase();
    match ext.as_str() {
        "jpg" | "jpeg" => {
            let rgb = flatten_white(img);
            let file = std::fs::File::create(output)?;
            let mut writer = std::io::BufWriter::new(file);
            JpegEncoder::new_with_quality(&mut writer, quality(req))
                .encode_image(&DynamicImage::ImageRgb8(rgb))?;
            writer.flush()?;
        }
        "png" => {
            let file = std::fs::File::create(output)?;
            let mut writer = std::io::BufWriter::new(file);
            let rgba = img.to_rgba8();
            PngEncoder::new_with_quality(
                &mut writer,
                CompressionType::Best,
                PngFilterType::Adaptive,
            )
            .write_image(
                rgba.as_raw(),
                rgba.width(),
                rgba.height(),
                image::ExtendedColorType::Rgba8,
            )?;
            writer.flush()?;
        }
        "webp" => {
            if scan::tool_status().cwebp {
                let tmp = write_png_temp(img, output.parent().unwrap_or(Path::new(".")))?;
                let status = Command::new("cwebp")
                    .arg("-quiet")
                    .arg("-q")
                    .arg(quality(req).to_string())
                    .arg(&tmp)
                    .arg("-o")
                    .arg(output)
                    .status();
                let _ = std::fs::remove_file(&tmp);
                match status {
                    Ok(s) if s.success() => {}
                    _ => return Err(AppError::new("encode", "cwebp failed.")),
                }
            } else {
                let file = std::fs::File::create(output)?;
                let mut writer = std::io::BufWriter::new(file);
                let rgba = img.to_rgba8();
                image::codecs::webp::WebPEncoder::new_lossless(&mut writer).write_image(
                    rgba.as_raw(),
                    rgba.width(),
                    rgba.height(),
                    image::ExtendedColorType::Rgba8,
                )?;
                writer.flush()?;
            }
        }
        "avif" => {
            if !scan::tool_status().avifenc {
                return Err(AppError::new(
                    "encode",
                    "AVIF output needs avifenc (brew install libavif).",
                ));
            }
            let tmp = write_png_temp(img, output.parent().unwrap_or(Path::new(".")))?;
            let speed = 6;
            let status = Command::new("avifenc")
                .arg("-q")
                .arg(quality(req).to_string())
                .arg("-s")
                .arg(speed.to_string())
                .arg(&tmp)
                .arg(output)
                .status();
            let _ = std::fs::remove_file(&tmp);
            match status {
                Ok(s) if s.success() => {}
                _ => return Err(AppError::new("encode", "avifenc failed.")),
            }
        }
        other => {
            return Err(AppError::new(
                "encode",
                format!("Unsupported output format: {other}"),
            ))
        }
    }
    Ok(())
}

pub fn process(
    input: &Path,
    req: &JobRequest,
    stage: &dyn Fn(f64, &str),
) -> AppResult<ImageOutcome> {
    stage(5.0, "decode");
    let img = load(input)?;

    stage(35.0, "resize");
    let resized = resize(img, req);
    let (width, height) = resized.dimensions();

    stage(65.0, "encode");
    let dir = if req.output_dir.trim().is_empty() {
        input.parent().unwrap_or(Path::new(".")).to_path_buf()
    } else {
        PathBuf::from(req.output_dir.trim())
    };
    std::fs::create_dir_all(&dir)?;
    let stem = input
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "image".to_string());
    let ext = output_format(input, req);
    let output = resolve_output(input, &dir, &stem, &req.suffix, ext, req.overwrite)?;

    encode(&resized, &output, req)?;
    stage(100.0, "done");

    let bytes = std::fs::metadata(&output)?.len();
    Ok(ImageOutcome {
        output,
        bytes,
        width,
        height,
    })
}
