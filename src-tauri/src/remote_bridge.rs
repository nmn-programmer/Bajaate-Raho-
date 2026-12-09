/*
 * Implement remote bridge behavior in the native desktop layer.
 * Handle work that needs Rust, operating-system APIs, or native audio.
 * Commands are registered by Tauri and called through `lib/native/`.
 */

use base64::Engine;
use hmac::{Hmac, Mac};
use reqwest::blocking::Client;
use reqwest::Method;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs::File;
use std::hash::{Hash, Hasher};
use std::io::{Read, Write};
use std::path::Path;
use std::process::Command;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use url::Url;

use crate::library_scanner::get_remote_cache_dir;

type HmacSha256 = Hmac<Sha256>;

const AUDIO_EXTENSIONS: [&str; 12] = [
    ".mp3", ".flac", ".wav", ".m4a", ".ogg", ".aac", ".opus", ".webm", ".wma", ".alac", ".aiff",
    ".caf",
];

#[derive(Debug, Deserialize)]
pub struct RemoteSyncRequest {
    pub action: Option<String>,
    #[serde(rename = "type")]
    pub drive_type: String,
    pub endpoint: String,
    pub bucket: Option<String>,
    pub region: Option<String>,
    pub username: Option<String>,
    pub password: Option<String>,
    #[serde(rename = "accessKeyId")]
    pub access_key_id: Option<String>,
    #[serde(rename = "secretAccessKey")]
    pub secret_access_key: Option<String>,
    #[serde(rename = "basePath")]
    pub base_path: Option<String>,
    #[serde(rename = "fileName")]
    pub file_name: Option<String>,
    pub content: Option<String>,
    #[serde(rename = "contentType")]
    pub content_type: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct RemoteScannedFile {
    pub name: String,
    pub path: String,
    pub url: String,
    pub size: u64,
    #[serde(rename = "lastModified")]
    pub last_modified: String,
    pub mime: String,
    pub format: String,
}

#[derive(Debug, Serialize)]
pub struct RemoteSyncResponse {
    pub connected: bool,
    pub files: Vec<RemoteScannedFile>,
    pub message: Option<String>,
    pub uploaded: Option<bool>,
    pub key: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct TauriHttpRequestPayload {
    pub url: String,
    pub method: Option<String>,
    pub headers: Option<HashMap<String, String>>,
    pub body: Option<String>,
    #[serde(rename = "timeoutMs")]
    pub timeout_ms: Option<u64>,
    #[serde(rename = "responseType")]
    pub response_type: Option<String>,
    #[serde(rename = "maxResponseBytes")]
    pub max_response_bytes: Option<usize>,
}

#[derive(Debug, Serialize)]
pub struct TauriHttpResponse {
    pub status: u16,
    pub ok: bool,
    pub body: String,
    #[serde(rename = "bodyBase64", skip_serializing_if = "Option::is_none")]
    pub body_base64: Option<String>,
    pub headers: HashMap<String, String>,
}

pub(crate) fn validate_remote_http_url(raw: &str, allow_private: bool) -> Result<Url, String> {
    let parsed = Url::parse(raw.trim()).map_err(|_| "Invalid URL".to_string())?;
    let scheme = parsed.scheme();
    if scheme != "http" && scheme != "https" {
        return Err("Only http and https URLs are supported".to_string());
    }
    let Some(host) = parsed.host_str() else {
        return Err("URL has no hostname".to_string());
    };
    if !allow_private {
        let lower = host.to_ascii_lowercase();
        if lower == "localhost"
            || lower == "127.0.0.1"
            || lower == "::1"
            || lower == "169.254.169.254"
            || lower.ends_with(".internal")
        {
            return Err("Refusing restricted local/metadata URL".to_string());
        }
        if let Ok(ip) = host.parse::<std::net::IpAddr>() {
            match ip {
                std::net::IpAddr::V4(v4) => {
                    let o = v4.octets();
                    if v4.is_loopback() || v4.is_private() || v4.is_link_local() || o[0] == 0 {
                        return Err("Refusing private network URL".to_string());
                    }
                }
                std::net::IpAddr::V6(v6) => {
                    if v6.is_loopback() || v6.is_unspecified() {
                        return Err("Refusing local IPv6 URL".to_string());
                    }
                }
            }
        }
    }
    Ok(parsed)
}

pub(crate) fn build_client(timeout_secs: u64) -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(timeout_secs))
        .redirect(reqwest::redirect::Policy::limited(6))
        .build()
        .map_err(|e| format!("Failed to initialize HTTP client: {e}"))
}

fn hmac_sha256(key: &[u8], data: &[u8]) -> Result<Vec<u8>, String> {
    let mut mac =
        <HmacSha256 as Mac>::new_from_slice(key).map_err(|e| format!("HMAC key error: {e}"))?;
    mac.update(data);
    Ok(mac.finalize().into_bytes().to_vec())
}

fn sha256_hex(data: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(data);
    hex_encode(&hasher.finalize())
}

fn hex_encode(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for b in bytes {
        out.push_str(&format!("{:02x}", b));
    }
    out
}

fn civil_from_days(days_since_unix_epoch: i64) -> (i64, u32, u32) {
    // Howard Hinnant's civil-from-days algorithm (UTC calendar date)
    let z = days_since_unix_epoch + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = y + if m <= 2 { 1 } else { 0 };
    (year, m as u32, d as u32)
}

fn current_amz_timestamps() -> (String, String) {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    let days = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    let (y, m, d) = civil_from_days(days);
    let hh = rem / 3600;
    let mm = (rem % 3600) / 60;
    let ss = rem % 60;
    let date_stamp = format!("{:04}{:02}{:02}", y, m, d);
    let amz_date = format!("{}T{:02}{:02}{:02}Z", date_stamp, hh, mm, ss);
    (amz_date, date_stamp)
}

fn encode_s3_uri_segment(seg: &str) -> String {
    let mut out = String::new();
    for &b in seg.as_bytes() {
        if matches!(b, b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{:02X}", b));
        }
    }
    out
}

fn encode_s3_path(raw_path: &str) -> String {
    let trimmed = raw_path.trim_start_matches('/');
    if trimmed.is_empty() {
        return "/".to_string();
    }
    let parts: Vec<String> = trimmed.split('/').map(encode_s3_uri_segment).collect();
    format!("/{}", parts.join("/"))
}

fn sign_s3_headers(
    method: &str,
    full_url: &Url,
    region: &str,
    access_key: &str,
    secret_key: &str,
    payload: &[u8],
    extra_headers: &[(&str, &str)],
) -> Result<Vec<(String, String)>, String> {
    let (amz_date, date_stamp) = current_amz_timestamps();
    let payload_hash = sha256_hex(payload);

    let host_header = match full_url.port() {
        Some(port) => format!("{}:{}", full_url.host_str().unwrap_or(""), port),
        None => full_url.host_str().unwrap_or("").to_string(),
    };

    let mut hdr_map: BTreeMap<String, String> = BTreeMap::new();
    hdr_map.insert("host".to_string(), host_header);
    hdr_map.insert("x-amz-content-sha256".to_string(), payload_hash.clone());
    hdr_map.insert("x-amz-date".to_string(), amz_date.clone());
    for (k, v) in extra_headers {
        hdr_map.insert(k.to_ascii_lowercase(), v.trim().to_string());
    }

    let mut canonical_headers = String::new();
    let mut signed_header_names = Vec::new();
    for (k, v) in &hdr_map {
        canonical_headers.push_str(&format!("{}:{}\n", k, v));
        signed_header_names.push(k.as_str());
    }
    let signed_headers = signed_header_names.join(";");

    // Canonical query string (sorted by encoded param name)
    let mut query_pairs: Vec<(String, String)> = full_url
        .query_pairs()
        .map(|(k, v)| (encode_s3_uri_segment(&k), encode_s3_uri_segment(&v)))
        .collect();
    query_pairs.sort();
    let canonical_query: String = query_pairs
        .into_iter()
        .map(|(k, v)| format!("{k}={v}"))
        .collect::<Vec<_>>()
        .join("&");

    let canonical_uri = encode_s3_path(full_url.path());
    let canonical_req = format!(
        "{}\n{}\n{}\n{}\n{}\n{}",
        method, canonical_uri, canonical_query, canonical_headers, signed_headers, payload_hash
    );

    let scope = format!("{date_stamp}/{region}/s3/aws4_request");
    let string_to_sign = format!(
        "AWS4-HMAC-SHA256\n{}\n{}\n{}",
        amz_date,
        scope,
        sha256_hex(canonical_req.as_bytes())
    );

    let k_date = hmac_sha256(
        format!("AWS4{secret_key}").as_bytes(),
        date_stamp.as_bytes(),
    )?;
    let k_region = hmac_sha256(&k_date, region.as_bytes())?;
    let k_service = hmac_sha256(&k_region, b"s3")?;
    let k_signing = hmac_sha256(&k_service, b"aws4_request")?;
    let sig = hex_encode(&hmac_sha256(&k_signing, string_to_sign.as_bytes())?);

    let auth_header = format!(
        "AWS4-HMAC-SHA256 Credential={access_key}/{scope}, SignedHeaders={signed_headers}, Signature={sig}"
    );

    let mut result = vec![
        ("Authorization".to_string(), auth_header),
        ("x-amz-date".to_string(), amz_date),
        ("x-amz-content-sha256".to_string(), payload_hash),
    ];
    for (k, v) in extra_headers {
        result.push(((*k).to_string(), (*v).to_string()));
    }
    Ok(result)
}

fn s3_bucket_base_url(endpoint: &str, bucket: &str) -> Result<Url, String> {
    let base = validate_remote_http_url(endpoint.trim_end_matches('/'), true)?;
    let joined = format!(
        "{}/{}",
        base.as_str().trim_end_matches('/'),
        encode_s3_uri_segment(bucket)
    );
    Url::parse(&joined).map_err(|e| format!("Invalid S3 URL: {e}"))
}

fn extract_xml_blocks<'a>(xml: &'a str, tag: &str) -> Vec<&'a str> {
    let open = format!("<{tag}>");
    let close = format!("</{tag}>");
    let mut blocks = Vec::new();
    let mut rest = xml;
    while let Some(s) = rest.find(&open) {
        let after_open = &rest[s + open.len()..];
        if let Some(e) = after_open.find(&close) {
            blocks.push(&after_open[..e]);
            rest = &after_open[e + close.len()..];
        } else {
            break;
        }
    }
    blocks
}

fn extract_xml_tag_value(block: &str, tag_local: &str) -> Option<String> {
    // Handles both <Tag>val</Tag> and <ns:Tag>val</ns:Tag>
    let mut pos = 0;
    while let Some(open_rel) = block[pos..].find('<') {
        let abs_open = pos + open_rel;
        let rest = &block[abs_open + 1..];
        let Some(gt) = rest.find('>') else { break };
        let tag_full = &rest[..gt];
        if !tag_full.starts_with('/') {
            let clean_name = tag_full
                .split_whitespace()
                .next()
                .unwrap_or("")
                .rsplit(':')
                .next()
                .unwrap_or("");
            if clean_name.eq_ignore_ascii_case(tag_local) {
                let inner_start = abs_open + 1 + gt + 1;
                if let Some(close_rel) = block[inner_start..].find("</") {
                    let close_start = inner_start + close_rel;
                    return Some(xml_unescape(&block[inner_start..close_start]));
                }
            }
        }
        pos = abs_open + 1 + gt + 1;
    }
    None
}

fn xml_unescape(input: &str) -> String {
    input
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
}

fn url_decode_lossy(input: &str) -> String {
    let mut out = Vec::with_capacity(input.len());
    let bytes = input.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn is_audio_filename(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    AUDIO_EXTENSIONS.iter().any(|ext| lower.ends_with(ext))
}

fn ext_of_filename(name: &str) -> String {
    Path::new(name)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_else(|| "mp3".to_string())
}

fn handle_webdav_sync(req: RemoteSyncRequest) -> Result<RemoteSyncResponse, String> {
    let clean_endpoint = req.endpoint.trim_end_matches('/');
    let base_parsed = validate_remote_http_url(clean_endpoint, true)?;
    let prefix = req
        .base_path
        .as_deref()
        .unwrap_or("")
        .trim_matches('/')
        .to_string();
    let target_url = if prefix.is_empty() {
        format!("{}/", clean_endpoint)
    } else {
        format!("{}/{}/", clean_endpoint, prefix)
    };

    let client = build_client(15)?;
    let apply_auth =
        |builder: reqwest::blocking::RequestBuilder| -> reqwest::blocking::RequestBuilder {
            if let (Some(u), Some(p)) = (req.username.as_deref(), req.password.as_deref()) {
                if !u.is_empty() {
                    return builder.basic_auth(u, Some(p));
                }
            }
            builder
        };

    let action = req.action.as_deref().unwrap_or("scan");

    if action == "test" {
        let resp = apply_auth(client.request(Method::OPTIONS, &target_url))
            .send()
            .map_err(|e| format!("WebDAV connection failed: {e}"))?;
        if resp.status().is_success() || resp.status().as_u16() == 207 {
            return Ok(RemoteSyncResponse {
                connected: true,
                files: Vec::new(),
                message: Some("WebDAV connection verified".to_string()),
                uploaded: None,
                key: None,
                error: None,
            });
        }
        return Ok(RemoteSyncResponse {
            connected: false,
            files: Vec::new(),
            message: None,
            uploaded: None,
            key: None,
            error: Some(format!("HTTP {}", resp.status().as_u16())),
        });
    }

    if action == "upload" {
        let Some(file_name) = req.file_name.as_deref() else {
            return Err("Missing fileName for upload".to_string());
        };
        let Some(content_b64) = req.content.as_deref() else {
            return Err("Missing content for upload".to_string());
        };
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(content_b64)
            .map_err(|e| format!("Invalid base64 upload content: {e}"))?;

        let parts: Vec<&str> = file_name.split('/').filter(|s| !s.is_empty()).collect();
        if parts.len() > 1 {
            let mkcol_method = Method::from_bytes(b"MKCOL").map_err(|e| e.to_string())?;
            let mut accum = target_url.trim_end_matches('/').to_string();
            for folder in &parts[..parts.len() - 1] {
                accum = format!("{accum}/{}", encode_s3_uri_segment(folder));
                let _ =
                    apply_auth(client.request(mkcol_method.clone(), format!("{accum}/"))).send();
            }
        }

        let put_url = format!(
            "{}{}",
            target_url,
            encode_s3_path(file_name).trim_start_matches('/')
        );
        let resp = apply_auth(
            client
                .put(&put_url)
                .header(
                    "Content-Type",
                    req.content_type.as_deref().unwrap_or("application/json"),
                )
                .body(bytes),
        )
        .send()
        .map_err(|e| format!("WebDAV upload failed: {e}"))?;

        if !resp.status().is_success()
            && resp.status().as_u16() != 201
            && resp.status().as_u16() != 204
        {
            return Err(format!(
                "WebDAV PUT returned HTTP {}",
                resp.status().as_u16()
            ));
        }
        return Ok(RemoteSyncResponse {
            connected: true,
            files: Vec::new(),
            message: None,
            uploaded: Some(true),
            key: None,
            error: None,
        });
    }

    // Recursive scan up to depth 3
    let propfind_method = Method::from_bytes(b"PROPFIND").map_err(|e| e.to_string())?;
    let mut discovered: Vec<RemoteScannedFile> = Vec::new();
    let mut visited: HashSet<String> = HashSet::new();
    let mut queue: Vec<(String, usize)> = vec![(target_url.clone(), 0)];
    let origin = format!(
        "{}://{}{}",
        base_parsed.scheme(),
        base_parsed.host_str().unwrap_or(""),
        base_parsed
            .port()
            .map(|p| format!(":{p}"))
            .unwrap_or_default()
    );

    let propfind_body = r#"<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:displayname/><d:getcontentlength/><d:getlastmodified/><d:getcontenttype/><d:resourcetype/></d:prop></d:propfind>"#;

    while let Some((dir_url, depth)) = queue.pop() {
        if depth > 3 || visited.contains(&dir_url) {
            continue;
        }
        visited.insert(dir_url.clone());

        let resp = match apply_auth(
            client
                .request(propfind_method.clone(), &dir_url)
                .header("Depth", "1")
                .header("Content-Type", "application/xml")
                .body(propfind_body),
        )
        .send()
        {
            Ok(r) => r,
            Err(e) => {
                if depth == 0 {
                    return Err(format!("WebDAV scan error: {e}"));
                }
                continue;
            }
        };

        if resp.status().as_u16() == 401 || resp.status().as_u16() == 403 {
            return Err(format!(
                "WebDAV authentication failed ({})",
                resp.status().as_u16()
            ));
        }
        let xml_text = resp.text().unwrap_or_default();
        let dir_path_norm = Url::parse(&dir_url)
            .map(|u| u.path().trim_end_matches('/').to_string())
            .unwrap_or_default();

        for resp_block in extract_xml_blocks(&xml_text, "response")
            .into_iter()
            .chain(extract_xml_blocks(&xml_text, "d:response"))
            .chain(extract_xml_blocks(&xml_text, "D:response"))
        {
            let Some(href) = extract_xml_tag_value(resp_block, "href") else {
                continue;
            };
            let abs_url = if href.starts_with("http://") || href.starts_with("https://") {
                href.clone()
            } else {
                format!("{}{}", origin, href)
            };
            let href_path = Url::parse(&abs_url)
                .map(|u| u.path().trim_end_matches('/').to_string())
                .unwrap_or_else(|_| href.trim_end_matches('/').to_string());
            if href_path == dir_path_norm {
                continue;
            }

            let is_col = resp_block.contains("<collection")
                || resp_block.contains("<d:collection")
                || resp_block.contains("<D:collection")
                || href.ends_with('/');

            if is_col {
                if depth < 3 {
                    let sub_url = if abs_url.ends_with('/') {
                        abs_url
                    } else {
                        format!("{abs_url}/")
                    };
                    queue.push((sub_url, depth + 1));
                }
                continue;
            }

            let decoded = url_decode_lossy(&href_path);
            let file_name = decoded.rsplit('/').next().unwrap_or("").to_string();
            if !is_audio_filename(&file_name) {
                continue;
            }
            let size = extract_xml_tag_value(resp_block, "getcontentlength")
                .and_then(|s| s.trim().parse::<u64>().ok())
                .unwrap_or(0);
            let last_modified =
                extract_xml_tag_value(resp_block, "getlastmodified").unwrap_or_default();
            let mime = extract_xml_tag_value(resp_block, "getcontenttype")
                .unwrap_or_else(|| "audio/mpeg".to_string());
            let format = ext_of_filename(&file_name);

            discovered.push(RemoteScannedFile {
                name: file_name,
                path: decoded,
                url: abs_url,
                size,
                last_modified,
                mime,
                format,
            });
        }
    }

    Ok(RemoteSyncResponse {
        connected: true,
        files: discovered,
        message: None,
        uploaded: None,
        key: None,
        error: None,
    })
}

fn handle_s3_sync(req: RemoteSyncRequest) -> Result<RemoteSyncResponse, String> {
    let bucket = req
        .bucket
        .as_deref()
        .filter(|b| !b.is_empty())
        .ok_or("Missing S3 bucket")?;
    let region = req
        .region
        .as_deref()
        .filter(|r| !r.is_empty())
        .unwrap_or("us-east-1");
    let access_key = req
        .access_key_id
        .as_deref()
        .filter(|a| !a.is_empty())
        .ok_or("Missing S3 accessKeyId")?;
    let secret_key = req
        .secret_access_key
        .as_deref()
        .filter(|s| !s.is_empty())
        .ok_or("Missing S3 secretAccessKey")?;
    let base_url = s3_bucket_base_url(&req.endpoint, bucket)?;
    let client = build_client(20)?;
    let action = req.action.as_deref().unwrap_or("scan");

    if action == "test" {
        let headers = sign_s3_headers("HEAD", &base_url, region, access_key, secret_key, b"", &[])?;
        let mut rb = client.head(base_url.as_str());
        for (k, v) in headers {
            rb = rb.header(&k, &v);
        }
        let resp = rb
            .send()
            .map_err(|e| format!("S3 connection failed: {e}"))?;
        if resp.status().is_success() {
            return Ok(RemoteSyncResponse {
                connected: true,
                files: Vec::new(),
                message: Some("S3 bucket accessible".to_string()),
                uploaded: None,
                key: None,
                error: None,
            });
        }
        return Ok(RemoteSyncResponse {
            connected: false,
            files: Vec::new(),
            message: None,
            uploaded: None,
            key: None,
            error: Some(format!("HTTP {}", resp.status().as_u16())),
        });
    }

    if action == "upload" {
        let file_name = req
            .file_name
            .as_deref()
            .ok_or("Missing fileName for upload")?;
        let content_b64 = req.content.as_deref().ok_or("Missing content for upload")?;
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(content_b64)
            .map_err(|e| format!("Invalid base64 upload content: {e}"))?;
        let prefix = req.base_path.as_deref().unwrap_or("").trim_matches('/');
        let key = if prefix.is_empty() {
            file_name.trim_start_matches('/').to_string()
        } else {
            format!("{}/{}", prefix, file_name.trim_start_matches('/'))
        };
        let put_url_str = format!(
            "{}/{}",
            base_url.as_str().trim_end_matches('/'),
            encode_s3_path(&key).trim_start_matches('/')
        );
        let put_url = Url::parse(&put_url_str).map_err(|e| format!("Invalid S3 key URL: {e}"))?;
        let ctype = req.content_type.as_deref().unwrap_or("application/json");
        let headers = sign_s3_headers(
            "PUT",
            &put_url,
            region,
            access_key,
            secret_key,
            &bytes,
            &[("content-type", ctype)],
        )?;
        let mut rb = client.put(put_url.as_str()).body(bytes);
        for (k, v) in headers {
            rb = rb.header(&k, &v);
        }
        let resp = rb.send().map_err(|e| format!("S3 upload failed: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!("S3 PUT returned HTTP {}", resp.status().as_u16()));
        }
        return Ok(RemoteSyncResponse {
            connected: true,
            files: Vec::new(),
            message: None,
            uploaded: Some(true),
            key: Some(key),
            error: None,
        });
    }

    // ListObjectsV2 paginated scan
    let prefix = req.base_path.as_deref().unwrap_or("").trim_matches('/');
    let mut files = Vec::new();
    let mut continuation: Option<String> = None;

    for _page in 0..25 {
        let mut list_url = base_url.clone();
        {
            let mut qp = list_url.query_pairs_mut();
            qp.append_pair("list-type", "2");
            qp.append_pair("max-keys", "1000");
            if !prefix.is_empty() {
                qp.append_pair("prefix", prefix);
            }
            if let Some(ref token) = continuation {
                qp.append_pair("continuation-token", token);
            }
        }
        let headers = sign_s3_headers("GET", &list_url, region, access_key, secret_key, b"", &[])?;
        let mut rb = client.get(list_url.as_str());
        for (k, v) in headers {
            rb = rb.header(&k, &v);
        }
        let resp = rb
            .send()
            .map_err(|e| format!("S3 ListObjects failed: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!(
                "S3 ListObjectsV2 returned HTTP {}",
                resp.status().as_u16()
            ));
        }
        let xml = resp.text().unwrap_or_default();
        for item in extract_xml_blocks(&xml, "Contents") {
            let Some(key) = extract_xml_tag_value(item, "Key") else {
                continue;
            };
            let name = key.rsplit('/').next().unwrap_or(&key).to_string();
            if !is_audio_filename(&name) {
                continue;
            }
            let size = extract_xml_tag_value(item, "Size")
                .and_then(|s| s.parse::<u64>().ok())
                .unwrap_or(0);
            let last_modified = extract_xml_tag_value(item, "LastModified").unwrap_or_default();
            let obj_url = format!(
                "{}/{}",
                base_url.as_str().trim_end_matches('/'),
                encode_s3_path(&key).trim_start_matches('/')
            );
            let format = ext_of_filename(&name);
            files.push(RemoteScannedFile {
                name,
                path: key,
                url: obj_url,
                size,
                last_modified,
                mime: format!("audio/{format}"),
                format,
            });
        }
        if extract_xml_tag_value(&xml, "IsTruncated").as_deref() == Some("true") {
            continuation = extract_xml_tag_value(&xml, "NextContinuationToken");
            if continuation.is_none() {
                break;
            }
        } else {
            break;
        }
    }

    Ok(RemoteSyncResponse {
        connected: true,
        files,
        message: None,
        uploaded: None,
        key: None,
        error: None,
    })
}

#[tauri::command]
pub async fn remote_drive_sync(request: RemoteSyncRequest) -> Result<RemoteSyncResponse, String> {
    tauri::async_runtime::spawn_blocking(move || match request.drive_type.as_str() {
        "webdav" => handle_webdav_sync(request),
        "s3" => handle_s3_sync(request),
        other => Err(format!("Unsupported drive type: {other}")),
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Debug, Deserialize)]
pub struct FetchRemoteAudioPayload {
    pub url: String,
    #[serde(rename = "driveType")]
    pub drive_type: Option<String>,
    pub username: Option<String>,
    pub password: Option<String>,
    pub endpoint: Option<String>,
    pub bucket: Option<String>,
    pub region: Option<String>,
    #[serde(rename = "accessKeyId")]
    pub access_key_id: Option<String>,
    #[serde(rename = "secretAccessKey")]
    pub secret_access_key: Option<String>,
    #[serde(rename = "objectKey")]
    pub object_key: Option<String>,
}

#[tauri::command]
pub async fn fetch_remote_drive_audio(payload: FetchRemoteAudioPayload) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut hasher = std::collections::hash_map::DefaultHasher::new();
        payload.url.hash(&mut hasher);
        payload.object_key.hash(&mut hasher);
        let hash = hasher.finish();

        let ext = Url::parse(&payload.url)
            .ok()
            .and_then(|u| u.path().rsplit('.').next().map(|e| e.to_ascii_lowercase()))
            .filter(|e| e.len() <= 5 && e.chars().all(|c| c.is_ascii_alphanumeric()))
            .unwrap_or_else(|| "mp3".to_string());
        let cached_path = get_remote_cache_dir().join(format!("{:016x}.{}", hash, ext));
        if cached_path.is_file()
            && cached_path
                .metadata()
                .map(|m| m.len() > 256)
                .unwrap_or(false)
        {
            return Ok(cached_path.to_string_lossy().into_owned());
        }

        let client = build_client(60)?;
        let resp = if payload.drive_type.as_deref() == Some("s3") {
            let endpoint = payload.endpoint.as_deref().unwrap_or("");
            let bucket = payload.bucket.as_deref().unwrap_or("");
            let key = payload.object_key.as_deref().unwrap_or("");
            let region = payload.region.as_deref().unwrap_or("us-east-1");
            let access_key = payload.access_key_id.as_deref().unwrap_or("");
            let secret_key = payload.secret_access_key.as_deref().unwrap_or("");
            if !endpoint.is_empty()
                && !bucket.is_empty()
                && !key.is_empty()
                && !access_key.is_empty()
            {
                let base_url = s3_bucket_base_url(endpoint, bucket)?;
                let get_url_str = format!(
                    "{}/{}",
                    base_url.as_str().trim_end_matches('/'),
                    encode_s3_path(key).trim_start_matches('/')
                );
                let get_url = Url::parse(&get_url_str).map_err(|e| e.to_string())?;
                let headers =
                    sign_s3_headers("GET", &get_url, region, access_key, secret_key, b"", &[])?;
                let mut rb = client.get(get_url.as_str());
                for (k, v) in headers {
                    rb = rb.header(&k, &v);
                }
                rb.send()
                    .map_err(|e| format!("Failed fetching S3 object: {e}"))?
            } else {
                let parsed = validate_remote_http_url(&payload.url, true)?;
                client
                    .get(parsed)
                    .send()
                    .map_err(|e| format!("Failed fetching remote audio: {e}"))?
            }
        } else {
            let parsed = validate_remote_http_url(&payload.url, true)?;
            let mut rb = client.get(parsed);
            if let (Some(u), Some(p)) = (payload.username.as_deref(), payload.password.as_deref()) {
                if !u.is_empty() {
                    rb = rb.basic_auth(u, Some(p));
                }
            }
            rb.send()
                .map_err(|e| format!("Failed fetching remote audio: {e}"))?
        };

        if !resp.status().is_success() {
            return Err(format!(
                "Remote audio returned HTTP {}",
                resp.status().as_u16()
            ));
        }
        let bytes = resp
            .bytes()
            .map_err(|e| format!("Failed reading remote stream: {e}"))?;
        if bytes.is_empty() {
            return Err("Remote audio stream was empty".to_string());
        }
        let tmp = cached_path.with_extension("part");
        {
            let mut f = File::create(&tmp).map_err(|e| e.to_string())?;
            f.write_all(&bytes).map_err(|e| e.to_string())?;
            f.sync_all().map_err(|e| e.to_string())?;
        }
        std::fs::rename(&tmp, &cached_path).map_err(|e| e.to_string())?;
        Ok(cached_path.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| e.to_string())?
}

fn sniff_image_mime(bytes: &[u8], header_mime: Option<&str>) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Some("image/png");
    }
    if bytes.starts_with(&[0xff, 0xd8, 0xff]) {
        return Some("image/jpeg");
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return Some("image/webp");
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return Some("image/gif");
    }
    if let Some(hm) = header_mime {
        let lower = hm.to_ascii_lowercase();
        if lower.contains("png") {
            return Some("image/png");
        }
        if lower.contains("webp") {
            return Some("image/webp");
        }
        if lower.contains("gif") {
            return Some("image/gif");
        }
        if lower.contains("jpeg") || lower.contains("jpg") {
            return Some("image/jpeg");
        }
    }
    None
}

#[tauri::command]
pub async fn tauri_fetch_image_data_url(url: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let parsed = validate_remote_http_url(&url, false)?;
        let client = build_client(12)?;
        let resp = client
            .get(parsed)
            .header("Accept", "image/avif,image/webp,image/png,image/jpeg,*/*")
            .header(
                "User-Agent",
                "Mozilla/5.0 (compatible; BajaateRaho/5.2; Audio-Library)",
            )
            .send()
            .map_err(|e| format!("Image fetch failed: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!("Upstream image HTTP {}", resp.status().as_u16()));
        }
        let header_mime = resp
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .map(str::to_string);

        const MAX_IMG: usize = 8 * 1024 * 1024;
        let mut bytes = Vec::new();
        resp.take((MAX_IMG + 1) as u64)
            .read_to_end(&mut bytes)
            .map_err(|e| format!("Failed reading image bytes: {e}"))?;
        if bytes.len() > MAX_IMG {
            return Err("Image exceeds 8 MiB limit".to_string());
        }
        let mime = sniff_image_mime(&bytes, header_mime.as_deref())
            .ok_or("URL did not return valid image data")?;
        let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
        Ok(format!("data:{mime};base64,{b64}"))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn tauri_transcode_audio_bytes(
    audio_base64: String,
    source_ext: Option<String>,
    target_format: Option<String>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let input_bytes = base64::engine::general_purpose::STANDARD
            .decode(audio_base64)
            .map_err(|e| format!("Invalid base64 audio payload: {e}"))?;
        if input_bytes.is_empty() || input_bytes.len() > 64 * 1024 * 1024 {
            return Err("Audio payload empty or exceeds 64 MiB limit".to_string());
        }
        let safe_src_ext = source_ext
            .unwrap_or_else(|| "audio".to_string())
            .chars()
            .filter(|c| c.is_ascii_alphanumeric())
            .take(8)
            .collect::<String>();
        let target = match target_format.as_deref() {
            Some("wav") => "wav",
            _ => "mp3",
        };
        let unique = format!(
            "bajaate-transcode-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos()
        );
        let dir = std::env::temp_dir().join(&unique);
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let in_path = dir.join(format!(
            "in.{}",
            if safe_src_ext.is_empty() {
                "bin"
            } else {
                &safe_src_ext
            }
        ));
        let out_path = dir.join(format!("out.{target}"));

        let cleanup_dir = dir.clone();
        let _guard = scopeguard_remove(cleanup_dir);

        std::fs::write(&in_path, &input_bytes).map_err(|e| e.to_string())?;

        let mut cmd = Command::new("ffmpeg");
        cmd.arg("-y")
            .arg("-v")
            .arg("error")
            .arg("-i")
            .arg(&in_path)
            .arg("-vn");
        if target == "wav" {
            cmd.args(["-c:a", "pcm_s16le", "-f", "wav"]);
        } else {
            cmd.args(["-c:a", "libmp3lame", "-b:a", "192k", "-f", "mp3"]);
        }
        cmd.arg(&out_path);

        let status = cmd
            .status()
            .map_err(|e| format!("FFmpeg executable unavailable ({e})"))?;
        if !status.success() || !out_path.is_file() {
            return Err("FFmpeg failed to transcode audio".to_string());
        }
        let output_bytes = std::fs::read(&out_path).map_err(|e| e.to_string())?;
        Ok(base64::engine::general_purpose::STANDARD.encode(output_bytes))
    })
    .await
    .map_err(|e| e.to_string())?
}

struct DirGuard(std::path::PathBuf);
impl Drop for DirGuard {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
fn scopeguard_remove(path: std::path::PathBuf) -> DirGuard {
    DirGuard(path)
}

#[tauri::command]
pub async fn tauri_http_request(
    payload: TauriHttpRequestPayload,
) -> Result<TauriHttpResponse, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let parsed = validate_remote_http_url(&payload.url, false)?;
        let timeout_secs = payload.timeout_ms.unwrap_or(15_000).clamp(1_000, 60_000) / 1000;
        let client = build_client(timeout_secs)?;
        let method_str = payload
            .method
            .as_deref()
            .unwrap_or("GET")
            .to_ascii_uppercase();
        let method = Method::from_bytes(method_str.as_bytes())
            .map_err(|_| format!("Invalid HTTP method: {method_str}"))?;

        let mut rb = client.request(method, parsed);
        if let Some(hdrs) = payload.headers {
            for (k, v) in hdrs {
                rb = rb.header(&k, &v);
            }
        }
        if let Some(body) = payload.body {
            rb = rb.body(body);
        }
        let resp = rb.send().map_err(|e| format!("HTTP request failed: {e}"))?;
        let status = resp.status().as_u16();
        let ok = resp.status().is_success();
        let mut resp_headers = HashMap::new();
        for (k, v) in resp.headers() {
            if let Ok(vs) = v.to_str() {
                resp_headers.insert(k.as_str().to_ascii_lowercase(), vs.to_string());
            }
        }
        let (body, body_base64) = if payload.response_type.as_deref() == Some("base64") {
            let limit = payload
                .max_response_bytes
                .unwrap_or(64 * 1024 * 1024)
                .clamp(1, 128 * 1024 * 1024);
            if resp
                .content_length()
                .is_some_and(|size| size > limit as u64)
            {
                return Err(format!(
                    "HTTP response exceeds the {limit}-byte download limit"
                ));
            }
            let bytes = resp
                .bytes()
                .map_err(|e| format!("HTTP response read failed: {e}"))?;
            if bytes.len() > limit {
                return Err(format!(
                    "HTTP response exceeds the {limit}-byte download limit"
                ));
            }
            (
                String::new(),
                Some(base64::engine::general_purpose::STANDARD.encode(bytes)),
            )
        } else {
            (resp.text().unwrap_or_default(), None)
        };
        Ok(TauriHttpResponse {
            status,
            ok,
            body,
            body_base64,
            headers: resp_headers,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_urls_and_blocks_private_for_public_proxies() {
        assert!(validate_remote_http_url("https://musicbrainz.org/ws/2/", false).is_ok());
        assert!(validate_remote_http_url("http://127.0.0.1:8080/test", false).is_err());
        assert!(validate_remote_http_url("http://169.254.169.254/latest", false).is_err());
        assert!(validate_remote_http_url("http://192.168.1.50:5244/dav", true).is_ok());
        assert!(validate_remote_http_url("file:///etc/passwd", true).is_err());
    }

    #[test]
    fn xml_helpers_extract_namespaced_elements_and_unescape() {
        let sample = r#"
          <d:multistatus xmlns:d="DAV:">
            <d:response>
              <d:href>/dav/Track%20One%20%26%20Two.flac</d:href>
              <d:propstat><d:prop>
                <d:getcontentlength>4096</d:getcontentlength>
                <d:getcontenttype>audio/flac</d:getcontenttype>
              </d:prop></d:propstat>
            </d:response>
          </d:multistatus>"#;
        let blocks = extract_xml_blocks(sample, "d:response");
        assert_eq!(blocks.len(), 1);
        assert_eq!(
            extract_xml_tag_value(blocks[0], "getcontentlength").as_deref(),
            Some("4096")
        );
        assert_eq!(
            url_decode_lossy("/dav/Track%20One%20%26%20Two.flac"),
            "/dav/Track One & Two.flac"
        );
    }

    #[test]
    fn s3_signing_produces_valid_aws4_authorization_header() {
        let url = Url::parse("https://s3.us-east-1.amazonaws.com/my-bucket?list-type=2").unwrap();
        let hdrs = sign_s3_headers(
            "GET",
            &url,
            "us-east-1",
            "AKIAEXAMPLE",
            "SECRETKEY",
            b"",
            &[],
        )
        .unwrap();
        let auth = &hdrs[0].1;
        assert!(auth.starts_with("AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE/"));
        assert!(auth.contains("SignedHeaders=host;x-amz-content-sha256;x-amz-date"));
    }

    #[test]
    fn image_mime_sniffer_detects_png_jpeg_and_webp() {
        assert_eq!(
            sniff_image_mime(b"\x89PNG\r\n\x1a\nxxxx", None),
            Some("image/png")
        );
        assert_eq!(
            sniff_image_mime(&[0xff, 0xd8, 0xff, 0xe0], None),
            Some("image/jpeg")
        );
        assert_eq!(sniff_image_mime(b"RIFF1234WEBP", None), Some("image/webp"));
        assert_eq!(sniff_image_mime(b"<html>nope</html>", None), None);
    }
}
