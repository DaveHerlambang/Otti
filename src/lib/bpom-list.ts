/**
 * Cosmetics that BPOM named in its press release. Typed over by hand from the PDF, with
 * the rendered pages as reference, because its text layer mixes up neighbouring rows.
 * To update: replace the entries and BPOM_LIST together.
 */
export const BPOM_LIST = {
  title: "Lampiran 1 Siaran Pers BPOM HM.01.1.07.26.190",
  /** ISO date of the press release. */
  publishedOn: "2026-07-13",
  url: "https://www.pom.go.id/storage/berkas/Lampiran%20I_Intensifikasi%20Pengawasan%20Kosmetik%202026.pdf",
} as const;

export type BpomStatus = "unregistered" | "revoked" | "prescription";

export interface BpomEntry {
  brand: string;
  product: string;
  status: BpomStatus;
  /** Banned or dangerous ingredient named by BPOM. */
  substance?: string;
  /** Any other reason BPOM gave. */
  note?: string;
}

const entry = (
  brand: string,
  product: string,
  status: BpomStatus = "unregistered",
  substance?: string,
  note?: string
): BpomEntry => ({ brand, product: `${brand} ${product}`.trim(), status, substance, note });

const MERCURY = "merkuri";
const RETINOIC_HQ = "asam retinoat dan hidrokinon";
const PROMO = "dipromosikan tidak sesuai definisi kosmetik";

export const BPOM_ENTRIES: BpomEntry[] = [
  entry("A DHA", "Beauty Care Day Cream", "unregistered", MERCURY),
  entry("A DHA", "Beauty Care Night Cream", "unregistered", MERCURY),
  entry("ACNE WHITE", "0,1 Obat Luar", "prescription"),
  entry("ADS", "Fashion Colour Make-Up Kit"),
  entry("AIRA GLOW", "Toner Badan"),
  entry("AIRA GLOW", "Lulur Dosting Radiant White Beauty"),
  entry("AKBEAUTY", "Body Spa Scrub"),
  entry("ASTRAGALUS", "Cream"),
  entry("BERRIJOY", "Anti Spot Crystal White Focus Weaken Spot & Repair Night Cream"),
  entry("BNC MANICURE", "Vitamin Super Nail Herdener"),
  entry("BRASOV", "Nail Polish No.125", "revoked", "pewarna merah K10 (CI 45170)"),
  entry("BRF SKINCARE", "Sabun Racikan Dokter"),
  entry("BRILLIANT", "Skin Essential Hydroquinone Tretinon Rejuv Topical Cream", "unregistered", RETINOIC_HQ),
  entry("BRILLIANT", "Skin Essential Hydroquinone Tretinon Rejuv Topical Solution", "unregistered", RETINOIC_HQ),
  entry("BYOUT SKINCARE", "Brightening Spot Cream", "revoked", RETINOIC_HQ),
  entry("CM SKIN GLOW EXPRESS", "Obat Luar", "prescription"),
  entry("COLLAGEN PLUS", "Vit E Day & Night Cream", "unregistered", MERCURY),
  entry("CR", "Night"),
  entry("CREAM AMPUH GLOWSKIN", "Day Cream"),
  entry("CREAM AMPUH GLOWSKIN", "Night Cream"),
  entry("CREAM AMPUH GLOWSKIN", "Toner"),
  entry("CREAM AMPUH GLOWSKIN", "Sabun"),
  entry("CREAM KELUPAS", "High Dosis"),
  entry("CREAM KELUPAS WHITENING", "Obat Luar", "prescription"),
  entry("CREAM MALAM FLEK GLOW WHITE", "Obat Luar", "prescription"),
  entry("CREAM PATEN", "Jerawat, Flek Tebal dan Whitening Glow"),
  entry("DAILY GLOW SUPER", "Cream Siang"),
  entry("DEVNEN", "Collagen Body Lotion"),
  entry("DINDA SKINCARE", "Bibit Pemutih", "unregistered", MERCURY),
  entry("DNM", "Eyebrow Cream"),
  entry("DR", "Pemutih Dokter", "unregistered", MERCURY),
  entry("DR. GOLD", "Super Quality SPF 30", "unregistered", MERCURY),
  entry("DUBAI RIA", "Body Lotion", "revoked", MERCURY),
  entry("ELIZA BEAUTY", "Day & Night Cream"),
  entry("ERNA", "Malaysia Whitening Cream"),
  entry("EXGYAN", "Goat Milk Nicotinamide Body Lotion"),
  entry("FUYAN", "Whitening and Freckle Removing"),
  entry("HANZION", "Dragon Blood Cream"),
  entry("HB SUPER WHITENING", "Body Whitening Malam Dosis Tinggi"),
  entry("HB SUPER WHITENING", "Body Whitening Siang Dosis Tinggi"),
  entry("HB SUPER WHITENING", "Sabun Pemutih"),
  entry("HB SUPER WHITENING", "Toner Strong"),
  entry("HB SUPER WHITENING", "Sabun Susu Pemutih"),
  entry("HCHANA", "Hand Cream"),
  entry("HERBAL", "Soap Beauty Care"),
  entry("HERBAL", "Moisturizing"),
  entry("HERBAL", "Whitening"),
  entry("HN", "Cream Malam", "unregistered", MERCURY),
  entry("HN", "Cream Siang", "unregistered", MERCURY),
  entry("HN", "Sabun"),
  entry("HN", "Toner"),
  entry("HUASURV", "Gold Retinol Snake Venom Gold Mask"),
  entry("INSTACARE", "Breast Serum", "revoked", undefined, PROMO),
  entry("INSTACARE", "Bigsaze Soap", "revoked", undefined, PROMO),
  entry("KOSMETIKU", "Cream Malam Flek"),
  entry("LABELLA", "Day Cream", "unregistered", MERCURY),
  entry("LAMEILA", "BB Cream"),
  entry("LAO LI SHI", ""),
  entry("LING ZHI", "CR Racikan Ling Zhi Day Cream with Vit. E", "unregistered", MERCURY),
  entry("LL SKINCARE SUPER WHITENING SKIN", "Body Toner Strong"),
  entry("LOTION", "Lotion Ultimate Glow"),
  entry("MAXIE", "Beautiful Night Cream", "revoked", "asam retinoat, mometason furoat, dan hidrokinon"),
  entry("MU KIT SIONG", "Cream U.V Whitening"),
  entry("MYHO", "Eyeshadow Pencil 2in1 Glitter 461"),
  entry("NATURAL 99", "Vitamin E Jingga", "unregistered", MERCURY),
  entry("NATURAL 99", "Vitamin E Putih", "unregistered", MERCURY),
  entry("NC SUPER WHITE", "Obat Luar", "prescription"),
  entry("NEW WSP", "Brightening Night Cream", "revoked", MERCURY),
  entry("NK GLOW SKIN", "Cream Glowing"),
  entry("NN INFUS SKIN CARE", "Paket"),
  entry("NRL", "Cosmetic Premium Day Cream", "unregistered", "hidrokinon"),
  entry("NRL", "Cosmetic Premium Night Cream", "unregistered", "hidrokinon"),
  entry("PINKY BEAUTY", "Handbody Extra Pink"),
  entry("PLANT BUBBLE DYEING", "Plant Extract Fruit Oil Dyeing Natural Black"),
  entry("Q-NIC CARE", "Whitening Underarm Serum"),
  entry("RAN MEDIS SKIN CARE", "Night Whitening Lama"),
  entry("RDL", "Hydroquinone Tretinoin Baby Face Solution 3", "unregistered", "hidrokinon dan tretinoin"),
  entry("RETINOL", "Night Retinol Cream"),
  entry("ROSE", "Cream White & Natural Cream", "unregistered", MERCURY),
  entry("RTETETOK", "Natural Essence Foundation Make-Up Stick"),
  entry("SADOER", "Vitamin C Whitening Cream"),
  entry("SALEP PELICIN", "Double Glow Forte"),
  entry("SARASKIN COSMETIC", "Night Cream Booster", "revoked", MERCURY),
  entry("SIMU", "Dragon Blood Cream"),
  entry("SP SPECIAL", "UV Whitening Cream", "unregistered", MERCURY),
  entry("STEREOSCOTIC PLEIOTROPY", "Eyebrow Pencil"),
  entry("SUNSCREEN BB GLOWING", "Day Cream SPF 50++ Obat Luar", "prescription"),
  entry("SUPER DOUBLE GLOWING EXPRESS", "Obat Luar", "prescription"),
  entry("SVMY", "Silky Beauty Eyebrow"),
  entry("SW GLOW'S", "Night Cream", "revoked", MERCURY),
  entry("TABITA", "Daily Cream", "unregistered", MERCURY),
  entry("TABITA GLOW", "Original Serum Vit E"),
  entry("TABITA GLOW", "Daily Cream", "unregistered", MERCURY),
  entry("TEMULAWAK NEW", "Day & Night Cream Beauty Whitening Cream Night", "unregistered", MERCURY),
  entry("TINA BEAUTY", "Night Lotion Premium", "revoked", "hidrokinon"),
  entry("WBS COSMETICS", "Night Cream Series Glow", "revoked", MERCURY),
  entry("ZNXIMER", "Gel Polish"),
  entry("@MI.BEAUTYCARE", "Body Toner"),
  entry("4K PLUS", "Whitening Night Cream 5X", "unregistered", MERCURY),
];
