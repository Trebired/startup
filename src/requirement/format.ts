import { randomInt } from "node:crypto";
import { toTrimmedString as toString } from "@trebired/utils";
import type { ValueFormatConfig } from "#config-types";

function expandCharacters(spec: string): string {
  const chars: string[] = [];
  for (let index = 0; index < spec.length; index += 1) {
    const start = spec[index];
    if (spec[index + 1] === "-" && index + 2 < spec.length) {
      const end = spec[index + 2];
      for (let code = start.charCodeAt(0); code <= end.charCodeAt(0); code += 1) chars.push(String.fromCharCode(code));
      index += 2;
    } else {
      chars.push(start);
    }
  }
  return [...new Set(chars)].join("");
}

function escapeForPattern(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\-]/gu, "\\$&");
}

function formatCharacters(format: ValueFormatConfig): string {
  return expandCharacters(toString(format.characters));
}

function matchesFormat(value: string, format: ValueFormatConfig): boolean {
  const characters = formatCharacters(format);
  if (!characters || !(format.length > 0)) return false;
  const prefix = escapeForPattern(toString(format.prefix));
  return new RegExp(`^${prefix}[${escapeForPattern(characters)}]{${format.length}}$`, "u").test(value);
}

function generateFormattedValue(format: ValueFormatConfig): string {
  const characters = formatCharacters(format);
  let out = toString(format.prefix);
  for (let index = 0; index < format.length; index += 1) out += characters[randomInt(characters.length)];
  return out;
}

function describeFormat(format: ValueFormatConfig): string {
  const prefix = toString(format.prefix);
  const body = `${format.length} characters from ${toString(format.characters)}`;
  return prefix ? `${prefix} followed by ${body}` : body;
}

export { describeFormat, generateFormattedValue, matchesFormat };
