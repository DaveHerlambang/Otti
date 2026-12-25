"use client";

import { useEffect, useId, useRef, useState } from "react";
import { formatIdr } from "@/lib/rupiah";
import { MIN_PRICE, parseAmount, totalPrice, type PriceEdit } from "@/lib/user-price";

type FieldKey = keyof PriceEdit;

const OPTIONAL_FIELDS: Array<{ key: FieldKey; label: string }> = [
  { key: "shipping", label: "Ongkir" },
  { key: "fee", label: "Biaya layanan" },
  { key: "voucher", label: "Potongan voucher" },
];

const INPUT_CLASS =
  "w-full min-w-0 h-[48px] rounded-[12px] border-[1.5px] border-[#141B29] bg-white px-3 text-[16px] font-semibold text-[#141B29] outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF] aria-invalid:border-[#9F3A4C]";

interface PriceEditFormProps {
  productName: string;
  isMonthly: boolean;
  initial?: PriceEdit;
  onSave: (edit: PriceEdit) => void;
  onCancel: () => void;
}

/** Lets the user enter what their own shop charges. Everything stays in the browser. */
export function PriceEditForm({
  productName,
  isMonthly,
  initial,
  onSave,
  onCancel,
}: PriceEditFormProps) {
  const id = useId();
  const priceRef = useRef<HTMLInputElement>(null);
  const [values, setValues] = useState<Record<FieldKey, string>>(() => {
    const toText = (value?: number) => (value ? String(value) : "");
    return {
      price: toText(initial?.price),
      shipping: toText(initial?.shipping),
      fee: toText(initial?.fee),
      voucher: toText(initial?.voucher),
    };
  });
  const [error, setError] = useState<{ field: FieldKey; text: string } | null>(null);

  // The mobile and desktop layouts both hold this form, and only a visible input takes focus
  useEffect(() => priceRef.current?.focus(), []);

  const fields = [
    { key: "price" as const, label: isMonthly ? "Sewa per bulan" : "Harga barang" },
    ...(isMonthly ? [] : OPTIONAL_FIELDS),
  ];
  const read = (key: FieldKey) => (values[key].trim() ? parseAmount(values[key]) : 0);
  const draft = {
    price: read("price"),
    shipping: read("shipping"),
    fee: read("fee"),
    voucher: read("voucher"),
  };
  const isReadable = (value: typeof draft): value is PriceEdit =>
    Object.values(value).every((amount) => amount !== null);
  const total = isReadable(draft) ? totalPrice(draft) : null;

  function fail(form: HTMLFormElement, field: FieldKey, text: string) {
    setError({ field, text });
    (form.elements.namedItem(field) as HTMLInputElement | null)?.focus();
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const unreadable = fields.find(({ key }) => draft[key] === null);
    if (unreadable) {
      fail(form, unreadable.key, 'Angkanya gak kebaca. Tulis kayak "150000" atau "150rb" ya.');
    } else if (!draft.price || draft.price < MIN_PRICE) {
      fail(form, "price", 'Isi harganya lengkap ya, misal "150000" atau "150rb".');
    } else if (!isReadable(draft) || totalPrice(draft) < MIN_PRICE) {
      fail(form, "voucher", "Potongannya kegedean dibanding harganya. Cek lagi ya.");
    } else {
      onSave(draft);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-label={`Ubah harga ${productName}`}
      className="rounded-[14px] border-[1.5px] border-[#141B29] bg-[#FAF9F5] p-3.5 flex flex-col gap-3 fade-in"
    >
      <p className="m-0 text-[12.5px] leading-[1.45] text-[#4C5667]">
        Isi yang beneran kamu bayar buat{" "}
        <strong className="text-[#141B29]">{productName}</strong>. Cuma dipakai di
        layar kamu.
      </p>
      <div className="grid grid-cols-1 gap-3">
        {fields.map(({ key, label }) => {
          const hasError = error?.field === key;
          return (
            <div key={key} className="flex flex-col gap-1">
              <label
                htmlFor={`${id}-${key}`}
                className="block text-[12.5px] font-bold text-[#4C5667]"
              >
                {label} (Rp){key === "price" ? "" : ", opsional"}
              </label>
              <input
                ref={key === "price" ? priceRef : undefined}
                id={`${id}-${key}`}
                name={key}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                enterKeyHint="done"
                required={key === "price"}
                value={values[key]}
                onChange={(e) => {
                  setValues({ ...values, [key]: e.target.value });
                  if (hasError) setError(null);
                }}
                aria-invalid={hasError}
                aria-describedby={hasError ? `${id}-error` : undefined}
                className={INPUT_CLASS}
              />
              {hasError && (
                <p
                  id={`${id}-error`}
                  role="alert"
                  className="m-0 text-[12.5px] font-bold text-[#9F3A4C]"
                >
                  {error.text}
                </p>
              )}
            </div>
          );
        })}
      </div>
      {!isMonthly && total !== null && total >= MIN_PRICE && (
        <p className="m-0 text-[13px] font-bold text-[#1E40AF]">
          Total bayar: {formatIdr(total)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className="btn-pop h-[44px] px-4 text-[13.5px]">
          Pakai harga ini
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="h-[44px] px-3 border-0 bg-transparent text-[13px] font-bold text-[#4C5667] underline cursor-pointer"
        >
          Batal
        </button>
      </div>
    </form>
  );
}
