use std::collections::BTreeMap;

use crate::LiturgyError;

#[derive(Clone, Debug, PartialEq)]
pub(crate) enum Json {
    Null,
    Bool(bool),
    Number(String),
    String(String),
    Array(Vec<Json>),
    Object(BTreeMap<String, Json>),
}

impl Json {
    pub(crate) fn as_object(&self) -> Result<&BTreeMap<String, Json>, LiturgyError> {
        match self {
            Self::Object(map) => Ok(map),
            _ => Err(LiturgyError::new("expected an object")),
        }
    }

    pub(crate) fn as_str(&self) -> Result<&str, LiturgyError> {
        match self {
            Self::String(text) => Ok(text),
            _ => Err(LiturgyError::new("expected a string")),
        }
    }
}

struct Parser<'a> {
    bytes: &'a [u8],
    index: usize,
}

pub(crate) fn parse(text: &str) -> Result<Json, LiturgyError> {
    let mut parser = Parser {
        bytes: text.as_bytes(),
        index: 0,
    };
    parser.skip();
    let value = parser.value()?;
    parser.skip();
    if parser.index != parser.bytes.len() {
        return Err(LiturgyError::new("trailing json"));
    }
    Ok(value)
}

impl<'a> Parser<'a> {
    fn skip(&mut self) {
        while let Some(ch) = self.peek() {
            if ch == ' ' || ch == '\n' || ch == '\r' || ch == '\t' {
                self.bump();
            } else {
                break;
            }
        }
    }

    fn peek(&self) -> Option<char> {
        let rest = std::str::from_utf8(&self.bytes[self.index..]).ok()?;
        rest.chars().next()
    }

    fn bump(&mut self) -> Option<char> {
        let ch = self.peek()?;
        self.index += ch.len_utf8();
        Some(ch)
    }

    fn value(&mut self) -> Result<Json, LiturgyError> {
        self.skip();
        match self.peek() {
            Some('{') => self.object(),
            Some('[') => self.array(),
            Some('"') => Ok(Json::String(self.string()?)),
            Some('t') => self.literal("true", Json::Bool(true)),
            Some('f') => self.literal("false", Json::Bool(false)),
            Some('n') => self.literal("null", Json::Null),
            Some('-') | Some('0'..='9') => self.number(),
            _ => Err(LiturgyError::new("invalid json")),
        }
    }

    fn literal(&mut self, word: &str, value: Json) -> Result<Json, LiturgyError> {
        for expected in word.chars() {
            if self.bump() != Some(expected) {
                return Err(LiturgyError::new("invalid json literal"));
            }
        }
        Ok(value)
    }

    fn number(&mut self) -> Result<Json, LiturgyError> {
        let start = self.index;
        if self.peek() == Some('-') {
            self.bump();
        }
        if self.peek() == Some('0') {
            self.bump();
        } else if matches!(self.peek(), Some('1'..='9')) {
            while matches!(self.peek(), Some('0'..='9')) {
                self.bump();
            }
        } else {
            return Err(LiturgyError::new("invalid json number"));
        }
        if self.peek() == Some('.') {
            self.bump();
            if !matches!(self.peek(), Some('0'..='9')) {
                return Err(LiturgyError::new("invalid json number"));
            }
            while matches!(self.peek(), Some('0'..='9')) {
                self.bump();
            }
        }
        if matches!(self.peek(), Some('e' | 'E')) {
            self.bump();
            if matches!(self.peek(), Some('+' | '-')) {
                self.bump();
            }
            if !matches!(self.peek(), Some('0'..='9')) {
                return Err(LiturgyError::new("invalid json number"));
            }
            while matches!(self.peek(), Some('0'..='9')) {
                self.bump();
            }
        }
        let text = std::str::from_utf8(&self.bytes[start..self.index])
            .map_err(|_| LiturgyError::new("invalid json number"))?;
        Ok(Json::Number(text.to_string()))
    }

    fn object(&mut self) -> Result<Json, LiturgyError> {
        self.bump();
        let mut map = BTreeMap::new();
        loop {
            self.skip();
            if self.peek() == Some('}') {
                self.bump();
                break;
            }
            if !map.is_empty() {
                if self.bump() != Some(',') {
                    return Err(LiturgyError::new("expected a comma"));
                }
                self.skip();
            }
            if self.peek() != Some('"') {
                return Err(LiturgyError::new("expected an object key"));
            }
            let key = self.string()?;
            self.skip();
            if self.bump() != Some(':') {
                return Err(LiturgyError::new("expected a colon"));
            }
            let value = self.value()?;
            map.insert(key, value);
        }
        Ok(Json::Object(map))
    }

    fn array(&mut self) -> Result<Json, LiturgyError> {
        self.bump();
        let mut items = Vec::new();
        loop {
            self.skip();
            if self.peek() == Some(']') {
                self.bump();
                break;
            }
            if !items.is_empty() {
                if self.bump() != Some(',') {
                    return Err(LiturgyError::new("expected a comma"));
                }
                self.skip();
            }
            items.push(self.value()?);
        }
        Ok(Json::Array(items))
    }

    fn string(&mut self) -> Result<String, LiturgyError> {
        if self.bump() != Some('"') {
            return Err(LiturgyError::new("expected a string"));
        }
        let mut out = String::new();
        loop {
            match self.bump() {
                Some('"') => return Ok(out),
                Some('\\') => {
                    let escaped = self.bump();
                    match escaped {
                        Some('"') => out.push('"'),
                        Some('\\') => out.push('\\'),
                        Some('/') => out.push('/'),
                        Some('b') => out.push('\u{0008}'),
                        Some('f') => out.push('\u{000c}'),
                        Some('n') => out.push('\n'),
                        Some('r') => out.push('\r'),
                        Some('t') => out.push('\t'),
                        Some('u') => out.push(self.hex_char()?),
                        _ => return Err(LiturgyError::new("invalid json escape")),
                    }
                }
                Some(ch) => out.push(ch),
                None => return Err(LiturgyError::new("unterminated string")),
            }
        }
    }

    fn hex_char(&mut self) -> Result<char, LiturgyError> {
        let mut code = 0u32;
        for _ in 0..4 {
            let ch = self
                .bump()
                .ok_or_else(|| LiturgyError::new("short unicode escape"))?;
            let digit = ch
                .to_digit(16)
                .ok_or_else(|| LiturgyError::new("invalid unicode escape"))?;
            code = (code << 4) | digit;
        }
        char::from_u32(code).ok_or_else(|| LiturgyError::new("invalid unicode scalar"))
    }
}
