//! Live media smoke tests. Run with:
//! cargo test --lib smoke_media -- --ignored --nocapture

use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;

use image::{Rgb, RgbImage};

use crate::types::JobRequest;
use crate::{imaging, video};

fn request(kind: &str, output: &Path) -> JobRequest {
    JobRequest {
        kind: kind.to_string(),
        inputs: vec![],
        recursive: false,
        output_dir: output.to_string_lossy().to_string(),
        suffix: "-sm".to_string(),
        overwrite: true,
        width: Some(800),
        height: Some(800),
        resize_mode: "fit".to_string(),
        percent: Some(50.0),
        format: "jpeg".to_string(),
        quality: Some(70),
        allow_upscale: false,
        video_format: "mp4".to_string(),
        crf: Some(28),
        preset: Some("fast".to_string()),
    }
}

fn tmp(label: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "keizmedia-{label}-{}",
        uuid::Uuid::new_v4()
    ));
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn make_jpeg(path: &Path, w: u32, h: u32) {
    let mut img = RgbImage::new(w, h);
    for (x, y, px) in img.enumerate_pixels_mut() {
        *px = Rgb([(x % 255) as u8, (y % 255) as u8, 120]);
    }
    img.save(path).unwrap();
}

#[test]
#[ignore]
fn smoke_media_images() {
    let dir = tmp("images");
    let input = dir.join("photo.jpg");
    make_jpeg(&input, 2400, 1600);
    let req = request("image", &dir);

    let out = imaging::process(&input, &req, &|_, _| {}).expect("resize");
    assert!(out.output.exists());
    assert!(out.width <= 800 && out.height <= 800);
    assert_eq!((out.width, out.height), (800, 533));
    assert!(out.bytes > 0);

    let mut png_req = request("image", &dir);
    png_req.format = "png".to_string();
    png_req.resize_mode = "percent".to_string();
    png_req.percent = Some(25.0);
    let png = imaging::process(&input, &png_req, &|_, _| {}).expect("png");
    assert_eq!((png.width, png.height), (600, 400));
    assert!(png.output.extension().unwrap() == "png");

    let mut webp_req = request("image", &dir);
    webp_req.format = "webp".to_string();
    webp_req.quality = Some(60);
    let webp = imaging::process(&input, &webp_req, &|_, _| {}).expect("webp");
    assert!(webp.output.exists());
    assert_eq!(webp.output.extension().unwrap(), "webp");

    let mut avif_req = request("image", &dir);
    avif_req.format = "avif".to_string();
    avif_req.quality = Some(50);
    let avif = imaging::process(&input, &avif_req, &|_, _| {}).expect("avif");
    assert!(avif.output.exists());

    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
#[ignore]
fn smoke_media_video() {
    let dir = tmp("video");
    let input = dir.join("clip.mp4");
    let status = std::process::Command::new("ffmpeg")
        .args(["-y", "-loglevel", "error", "-f", "lavfi", "-i"])
        .arg("testsrc=size=640x360:rate=30")
        .args(["-t", "2", "-pix_fmt", "yuv420p"])
        .arg(&input)
        .status()
        .expect("generate clip");
    assert!(status.success());

    let mut req = request("video", &dir);
    req.width = Some(320);
    req.height = Some(240);
    req.video_format = "mp4".to_string();
    req.crf = Some(30);
    let cancel = AtomicBool::new(false);
    let out = video::process(&input, &req, &cancel, &|_| {}).expect("transcode");
    assert!(out.output.exists());
    assert_eq!((out.width, out.height), (320, 180));

    let info = video::probe(&out.output).expect("probe");
    assert_eq!(info.width, 320);
    assert_eq!(info.height, 180);
    assert!((info.duration_secs - 2.0).abs() < 0.5);

    let mut cancelled = AtomicBool::new(true);
    let err = video::process(&input, &req, &cancelled, &|_| {}).expect_err("cancel");
    assert_eq!(err.code, "cancelled");
    cancelled.store(false, std::sync::atomic::Ordering::Relaxed);

    let _ = std::fs::remove_dir_all(&dir);
}
