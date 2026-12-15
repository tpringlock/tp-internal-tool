/**
 * Partner catalogue fields (0050): template column keys (partner-sheet.ts)
 * <-> clients columns, plus the value normalisation shared by the import and
 * the edit form. Client-safe.
 */
import type { Client, ClientTextField } from "@/lib/db/types";
import type { HsttCustomer } from "@/lib/billing/hstt-export";

/** Text columns an import or the form may set, in template order. */
export const PARTNER_TEXT_FIELDS = [
  "name",
  "name_normal",
  "short_name",
  "tax_code",
  "address",
  "phone",
  "email",
  "bank_account",
  "bank_name",
  "representative",
  "representative_title",
  "contact_name",
  "contact_phone",
  "misa_code",
  "note",
] as const satisfies readonly ("name" | ClientTextField)[];

export type PartnerTextField = (typeof PARTNER_TEXT_FIELDS)[number];

/** B3 relation flags (suppliers only). */
export const RELATION_FIELDS = ["rents_to_tp", "rents_from_tp", "trades_with_tp"] as const;
export type RelationField = (typeof RELATION_FIELDS)[number];

/** Every column an import may write (besides the id). */
export type PartnerField = "code" | PartnerTextField | "is_customer" | "is_supplier" | RelationField;

/** Template column key (partner-sheet.ts) -> clients column. */
export const TEMPLATE_TO_FIELD: Readonly<Record<string, PartnerField>> = {
  ma: "code",
  ten_in_hoa: "name",
  ten_thuong: "name_normal",
  ten_rut_gon: "short_name",
  mst: "tax_code",
  dia_chi: "address",
  dien_thoai: "phone",
  email: "email",
  so_tk: "bank_account",
  ngan_hang: "bank_name",
  dai_dien: "representative",
  chuc_vu: "representative_title",
  lien_he: "contact_name",
  lien_he_sdt: "contact_phone",
  ma_misa: "misa_code",
  ghi_chu: "note",
  cho_tp_thue: "rents_to_tp",
  thue_cua_tp: "rents_from_tp",
  mua_ban: "trades_with_tp",
};

/** Collapse whitespace (incl. non-breaking spaces) and trim. */
export function cleanText(v: string): string {
  return v.replace(/[\s ﻿]+/g, " ").trim();
}

/** Text cell -> stored value: null when empty. */
export function textValue(v: string | null | undefined): string | null {
  const s = cleanText(v ?? "");
  return s === "" ? null : s;
}

/** Tax code with every space removed; null when empty. */
export function normalizeTaxCode(v: string | null | undefined): string | null {
  const s = (v ?? "").replace(/[\s ]+/g, "");
  return s === "" ? null : s;
}

/** Vietnamese tax code: 10 digits, or 10 digits + "-" + 3 digits (branch). */
export function isValidTaxCode(v: string): boolean {
  return /^\d{10}(-\d{3})?$/.test(v);
}

export function isValidEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

/**
 * Partner code: letters (accents allowed), digits and _ - . / ; no spaces.
 * Same rule for the form and the Excel import.
 */
export const PARTNER_CODE_RE = /^[\p{L}\p{N}_./-]+$/u;
export const PARTNER_CODE_MAX = 50;

/** Key used to compare codes: case and surrounding spaces ignored (0050 index). */
export function codeKey(v: string): string {
  return cleanText(v).toLowerCase();
}

/** Key used to spot a probable duplicate by name. */
export function nameKey(v: string): string {
  return cleanText(v.normalize("NFC")).toLowerCase();
}

/** The fields a partner row carries in the import / form. */
export type PartnerValues = Pick<Client, "code" | PartnerTextField | "is_customer" | "is_supplier" | RelationField>;

/** Display name for HSTT "Căn cứ": the normal-case name, else the printed name. */
export function partnerNormalName(p: Pick<Client, "name" | "name_normal">): string {
  return p.name_normal?.trim() || p.name;
}

/** Partner columns the HSTT prints as Bên A. */
export const BEN_A_COLUMNS =
  "id, code, name, name_normal, short_name, tax_code, address, phone, bank_account, bank_name, representative, representative_title";

export type BenAPartner = Pick<
  Client,
  | "id"
  | "code"
  | "name"
  | "name_normal"
  | "short_name"
  | "tax_code"
  | "address"
  | "phone"
  | "bank_account"
  | "bank_name"
  | "representative"
  | "representative_title"
>;

/**
 * A partner in the shape the HSTT export reads Bên A from (the old
 * billing_customers fields, '' for empty). "Căn cứ" uses the normal-case name
 * and falls back to the printed name.
 */
export function partnerAsBenA(p: BenAPartner): HsttCustomer {
  return {
    ten_in_hoa: p.name,
    ten_thuong: partnerNormalName(p),
    ten_rut_gon: p.short_name ?? "",
    dia_chi: p.address ?? "",
    dien_thoai: p.phone ?? "",
    so_tk: p.bank_account ?? "",
    ngan_hang: p.bank_name ?? "",
    mst: normalizeTaxCode(p.tax_code) ?? "",
    dai_dien: p.representative ?? "",
    chuc_vu: p.representative_title ?? "",
  };
}
