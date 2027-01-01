"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AsYouType,
  getCountries,
  getCountryCallingCode,
  isValidPhoneNumber,
  parsePhoneNumber,
  type CountryCode,
} from "libphonenumber-js";
import { hasFlag } from "country-flag-icons";
import { ChevronDown, Search } from "lucide-react";
import { cn } from "@/lib/utils";

interface CountryItem {
  code: CountryCode;
  name: string;
  dialCode: string;
}

type FlagSet = Record<string, React.ComponentType<{ title?: string }>>;
let flagSet: Promise<FlagSet> | undefined;
/** The drawings of every flag are large, so they are loaded after the page itself. */
const loadFlags = () => (flagSet ??= import("country-flag-icons/react/3x2").then((all) => all as unknown as FlagSet));

const COUNTRY_ITEMS: CountryItem[] = (() => {
  const displayNames =
    typeof Intl !== "undefined" && typeof Intl.DisplayNames !== "undefined"
      ? new Intl.DisplayNames(["en"], { type: "region" })
      : null;

  return getCountries()
    .map((code) => ({
      code,
      name: displayNames?.of(code) ?? code,
      dialCode: `+${getCountryCallingCode(code)}`,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
})();

function CountryFlag({
  country,
  label,
}: {
  country: CountryCode;
  label: string;
}) {
  const [flags, setFlags] = useState<FlagSet | null>(null);
  useEffect(() => {
    let open = true;
    loadFlags().then((all) => open && setFlags(() => all), () => { flagSet = undefined; });
    return () => { open = false; };
  }, []);
  const FlagComponent = flags?.[country];
  // Without the drawing, the two letters say the same.
  if (!hasFlag(country) || !FlagComponent) {
    return (
      <span className="inline-flex h-3.5 w-5 shrink-0 items-center justify-center rounded-[2px] bg-zinc-200 text-[9px] font-bold text-zinc-600">
        {country}
      </span>
    );
  }
  return (
    <span className="inline-flex h-3.5 w-5 shrink-0 overflow-hidden rounded-[2px] border border-zinc-200/80">
      <FlagComponent title={label} />
    </span>
  );
}

/**
 * Validates and normalizes any local or international phone input into strict E.164 format.
 * Returns null if the number is not a valid international phone number.
 */
export function normalizePhoneToE164(
  rawValue: string | undefined,
  country: CountryCode = "PK"
): string | null {
  const raw = rawValue?.trim();
  if (!raw) return null;

  try {
    if (raw.startsWith("+")) {
      if (!isValidPhoneNumber(raw)) return null;
      return parsePhoneNumber(raw).number;
    }
    if (!isValidPhoneNumber(raw, country)) return null;
    return parsePhoneNumber(raw, country).number;
  } catch {
    return null;
  }
}

export function InternationalPhoneInput({
  value,
  onChange,
  country: controlledCountry,
  onCountryChange,
  defaultCountry = "PK",
  placeholder = "0340 1234567",
  required = false,
  hasError = false,
  rightSlot,
  heightClass = "h-10",
}: {
  value: string;
  onChange: (nextValue: string) => void;
  country?: CountryCode;
  onCountryChange?: (nextCountry: CountryCode) => void;
  defaultCountry?: CountryCode;
  placeholder?: string;
  required?: boolean;
  hasError?: boolean;
  rightSlot?: React.ReactNode;
  heightClass?: string;
}) {
  const [internalCountry, setInternalCountry] =
    useState<CountryCode>(defaultCountry);
  const selectedCountry = controlledCountry ?? internalCountry;

  const [displayValue, setDisplayValue] = useState(value);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedItem = useMemo(
    () =>
      COUNTRY_ITEMS.find((c) => c.code === selectedCountry) ?? {
        code: "PK" as CountryCode,
        name: "Pakistan",
        dialCode: "+92",
      },
    [selectedCountry]
  );

  const filteredCountries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return COUNTRY_ITEMS;
    return COUNTRY_ITEMS.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.dialCode.includes(q)
    );
  }, [searchQuery]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const timer = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 20);
    const onOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDropdownOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onEscape);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onEscape);
    };
  }, [dropdownOpen]);

  const setCountry = (next: CountryCode) => {
    if (controlledCountry === undefined) {
      setInternalCountry(next);
    }
    onCountryChange?.(next);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (!raw.trim()) {
      setDisplayValue("");
      onChange("");
      return;
    }

    if (raw.trim().startsWith("+")) {
      const formatter = new AsYouType();
      const formatted = formatter.input(raw);
      const detectedCountry = formatter.getCountry();
      if (detectedCountry) {
        setCountry(detectedCountry);
      }
      setDisplayValue(formatted);
      const e164 = normalizePhoneToE164(raw, detectedCountry ?? selectedCountry);
      onChange(e164 ?? raw);
      return;
    }

    const formatted = new AsYouType(selectedCountry).input(raw);
    setDisplayValue(formatted);
    const e164 = normalizePhoneToE164(raw, selectedCountry);
    onChange(e164 ?? raw);
  };

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative flex items-stretch rounded-xl border bg-white transition-colors focus-within:border-amber-500",
        heightClass,
        hasError ? "border-rose-400 bg-rose-50/40" : "border-zinc-200"
      )}
    >
      {/* Searchable Country Trigger */}
      <button
        type="button"
        onClick={() => {
          setSearchQuery("");
          setDropdownOpen((prev) => !prev);
        }}
        aria-label="Select country dialing code"
        aria-expanded={dropdownOpen}
        className="inline-flex h-full shrink-0 items-center gap-1.5 rounded-l-xl border-r border-zinc-200 px-2.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 transition-colors cursor-pointer"
      >
        <CountryFlag
          country={selectedItem.code}
          label={selectedItem.name}
        />
        <span className="font-mono text-[11px] text-zinc-700">
          {selectedItem.dialCode}
        </span>
        <ChevronDown className="h-3 w-3 text-zinc-400" />
      </button>

      {/* Local / International Number Input */}
      <input
        type="tel"
        inputMode="tel"
        required={required}
        value={value === "" ? "" : displayValue}
        onChange={handleInputChange}
        placeholder={placeholder}
        className="min-w-0 flex-1 rounded-r-xl bg-transparent px-3 text-xs text-zinc-900 outline-none border-0"
      />

      {rightSlot && (
        <div className="flex items-center pr-2">{rightSlot}</div>
      )}

      {/* Searchable Country Dropdown */}
      {dropdownOpen && (
        <div className="absolute left-0 top-full z-50 mt-1.5 w-72 max-w-[calc(100vw-2.5rem)] overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl">
          <div className="border-b border-zinc-100 p-2">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-zinc-400" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search country or +code..."
                className="h-8 w-full rounded-lg border border-zinc-200 bg-zinc-50 pl-8 pr-2.5 text-xs outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="max-h-60 overflow-y-auto divide-y divide-zinc-100">
            {filteredCountries.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-zinc-500">
                No country found
              </p>
            ) : (
              filteredCountries.map((item) => {
                const isSelected = item.code === selectedItem.code;
                return (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => {
                      setCountry(item.code);
                      setDropdownOpen(false);
                      setSearchQuery("");
                      if (displayValue.trim() && !displayValue.trim().startsWith("+")) {
                        const reFormatted = new AsYouType(item.code).input(
                          displayValue
                        );
                        setDisplayValue(reFormatted);
                        const e164 = normalizePhoneToE164(
                          displayValue,
                          item.code
                        );
                        onChange(e164 ?? displayValue);
                      }
                    }}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-amber-50/70 cursor-pointer",
                      isSelected && "bg-amber-50 font-semibold text-amber-900"
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <CountryFlag country={item.code} label={item.name} />
                      <span className="truncate text-zinc-800">{item.name}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-zinc-500">
                      {item.dialCode}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
