//! Crate-level docs with `inline code` and a [link](https://example.com).
#![allow(dead_code, unused_variables)]

use std::collections::{BTreeMap, HashMap};
use std::fmt::{self, Debug, Display};
use std::sync::Arc;

/// A shape with an area. See [`Shape::area`].
pub trait Shape: Debug + Send + Sync {
    const SIDES: u32;
    type Unit: Display;
    fn area(&self) -> f64;
    fn describe(&self) -> String {
        format!("{:?} has area {:.2} and {} sides", self, self.area(), Self::SIDES)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct Rectangle {
    pub width: f64,
    pub(crate) height: f64,
}

#[derive(Debug)]
pub enum Token<'a> {
    Ident(&'a str),
    Number { value: i64, radix: u8 },
    Punct(char),
    Eof,
}

impl Shape for Rectangle {
    const SIDES: u32 = 4;
    type Unit = &'static str;
    fn area(&self) -> f64 {
        self.width * self.height
    }
}

impl fmt::Display for Rectangle {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}x{}", self.width, self.height)
    }
}

macro_rules! square {
    ($x:expr) => {
        $x * $x
    };
    ($($x:expr),+ $(,)?) => { vec![$(square!($x)),+] };
}

static GREETING: &str = "hello\tworld\n";
const MAX: usize = 0xFF_usize + 0b1010 + 1_000;

pub fn longest<'a, T>(a: &'a [T], b: &'a [T]) -> &'a [T]
where
    T: PartialOrd + Copy,
{
    if a.len() >= b.len() { a } else { b }
}

async fn fetch(id: u32) -> Result<String, Box<dyn std::error::Error>> {
    let raw = r#"{"id": 1, "name": "x"}"#;
    let bytes = b"bytes\x00";
    let c = 'c';
    let esc = '\n';
    Ok(format!("{id}: {raw} {bytes:?} {c}{esc}"))
}

fn main() {
    let mut counts: HashMap<String, usize> = HashMap::new();
    let shared = Arc::new(Rectangle { width: 3.0, height: 4.5e1 });
    let words = vec!["a", "b", "a"];
    for (i, w) in words.iter().enumerate() {
        *counts.entry(w.to_string()).or_insert(0) += 1;
        if i % 2 == 0 && !w.is_empty() || i > MAX {
            continue;
        }
    }
    let total: usize = counts.values().copied().filter(|&n| n > 1).map(|n| n as usize * 2).sum();
    let label = match total {
        0 => "none",
        1..=9 => "few",
        n if n % 2 == 0 => "even",
        _ => "many",
    };
    let tok = Token::Number { value: -42, radix: 10 };
    if let Token::Number { value, .. } = &tok {
        println!("{label} {value} {} {:>8.3}", square!(3), shared.area());
    }
    let closure = move |x: i32| -> i32 { x + 1 };
    let _ = unsafe { std::mem::transmute::<u32, f32>(1) };
    /* block comment with TODO: something */
    loop {
        break;
    }
    while let Some(top) = Some(closure(1)).filter(|v| *v < 0) {
        eprintln!("unreachable: {top}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn area_works() {
        let r = Rectangle { width: 2.0, height: 3.0 };
        assert_eq!(r.area(), 6.0, "area of {r}");
        assert!(matches!(Token::Eof, Token::Eof));
    }
}
