"use client";

import { TimeAgo } from "@/components/ui/TimeAgo";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";
import React, { Fragment, useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  HelpCircle,
  MapPin,
  MessageSquareHeart,
  Phone,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  ThumbsDown,
  ThumbsUp,
  Utensils,
} from "lucide-react";
import { useLiveData } from "@/components/realtime/hooks";
import { nearbyPages } from "@/lib/nearby-pages";
import { TOPICS } from "@/lib/realtime/topics";
import { BilingualGuideModal } from "@/components/ui/BilingualGuideModal";
import { useToast } from "@/components/ui/ToastProvider";
import { PUBLIC_REVIEWS_GUIDE } from "@/config/system-guides";
import {
  formatRestaurantTimings,
  isRestaurantOpenNow,
} from "@/lib/restaurant-hours";
import { cn } from "@/lib/utils";
import type { ParsedReviewDetail } from "@/services/reviews.service";

interface PublicReviewsPageProps {
  restaurant: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    address: string | null;
    phone: string | null;
    openingTime: string | null;
    closingTime: string | null;
    openingDays: string | null;
    publicReviewsEnabled?: boolean;
    reviewsPerPage?: number;
  };
  stats: {
    average: number;
    count: number;
    recommendPercent: number | null;
    distribution: Array<{ star: number; count: number }>;
  };
  reviews: ParsedReviewDetail[];
  isDashboard?: boolean;
  backFrom?: string;
  backToken?: string;
  /** Extra details under each review, for staff screens only. */
  staffNote?: (reviewId: string) => React.ReactNode;
  focusedId?: string | null;
}

function RatingStars({ rating, size = "sm" }: { rating: number; size?: "sm" | "lg" }) {
  return (
    <div className="inline-flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={cn(
            size === "lg" ? "h-5 w-5" : "h-3.5 w-3.5",
            n <= Math.round(rating)
              ? "fill-amber-400 text-amber-500"
              : "text-zinc-200"
          )}
        />
      ))}
    </div>
  );
}

export function PublicReviewsPage({
  restaurant: initialRestaurant,
  stats: initialStats,
  reviews: initialReviews,
  isDashboard = false,
  backFrom,
  backToken,
  staffNote,
  focusedId,
}: PublicReviewsPageProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [restaurant, setRestaurant] = useState(initialRestaurant);
  const [stats, setStats] = useState(initialStats);
  const [reviews, setReviews] = useState(initialReviews);
  const focusedReview = reviews.find((r) => r.id === focusedId);
  const [refreshing, setRefreshing] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [starFilter, setStarFilter] = useState<"ALL" | 5 | 4 | 3 | "LOW">("ALL");
  const [sortBy, setSortBy] = useState<"NEWEST" | "HIGHEST" | "LOWEST">("NEWEST");
  const [search, setSearch] = useState("");
  const [pageSize, setPageSize] = useState<number>(
    restaurant.reviewsPerPage && restaurant.reviewsPerPage >= 2
      ? restaurant.reviewsPerPage
      : 6
  );
  const [currentPage, setCurrentPage] = useState(1);

  const handleRefresh = useCallback(
    async (silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const endpoint = isDashboard
          ? `/api/reviews?t=${Date.now()}`
          : `/api/public/r/${restaurant.slug}/reviews?t=${Date.now()}`;
        const [res] = await Promise.all([
          fetch(endpoint, { cache: "no-store" }),
          silent ? Promise.resolve() : new Promise((r) => setTimeout(r, 650)),
        ]);
        if (!res.ok) {
          if (!silent) {
            toast({
              variant: "error",
              title: "Could not refresh reviews",
              description: `Server returned HTTP ${res.status}.`,
            });
          }
          return;
        }
        const fresh = (await res.json()) as {
          restaurant?: PublicReviewsPageProps["restaurant"];
          stats?: PublicReviewsPageProps["stats"];
          reviews?: ParsedReviewDetail[];
        };
        if (fresh.restaurant) setRestaurant(fresh.restaurant);
        if (fresh.stats) setStats(fresh.stats);
        if (Array.isArray(fresh.reviews)) setReviews(fresh.reviews);
        if (fresh.restaurant?.reviewsPerPage) {
          setPageSize(fresh.restaurant.reviewsPerPage);
        }
        if (!silent) {
          toast({
            variant: "success",
            title: "Reviews refreshed",
          });
        }
      } catch {
        if (!silent) {
          toast({
            variant: "error",
            title: "Network error",
            description: "Unable to refresh reviews right now.",
          });
        }
      } finally {
        if (!silent) setRefreshing(false);
      }
    },
    [isDashboard, restaurant.slug, setPageSize, toast]
  );

  useLiveData(TOPICS.reviews, () => handleRefresh(true));

  const timingsLabel = formatRestaurantTimings(restaurant);
  const openNow = isRestaurantOpenNow(
    restaurant.openingTime,
    restaurant.closingTime
  );

  const filteredReviews = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = reviews.filter((r) => {
      if (starFilter === 5 && r.rating !== 5) return false;
      if (starFilter === 4 && r.rating !== 4) return false;
      if (starFilter === 3 && r.rating !== 3) return false;
      if (starFilter === "LOW" && r.rating > 2) return false;

      if (q) {
        const hay = [
          r.guestName,
          r.writtenComment ?? "",
          r.tableNumber ?? "",
          ...r.tags,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === "HIGHEST") {
      return [...list].sort((a, b) => b.rating - a.rating);
    }
    if (sortBy === "LOWEST") {
      return [...list].sort((a, b) => a.rating - b.rating);
    }
    return list;
  }, [reviews, starFilter, sortBy, search]);

  const totalPages = Math.max(1, Math.ceil(filteredReviews.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedReviews = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredReviews.slice(start, start + pageSize);
  }, [filteredReviews, safePage, pageSize]);

  const pageStart = filteredReviews.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const pageEnd = Math.min(safePage * pageSize, filteredReviews.length);

  const renderBackButton = () => {
    if (isDashboard) return null;
    if (backFrom === "feedback") {
      return backToken ? (
        <Link
          href={`/r/${restaurant.slug}/t/${backToken}`}
          className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 shadow-2xs hover:bg-zinc-50 transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Customer Feedback
        </Link>
      ) : (
        <button
          type="button"
          onClick={() => router.back()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 shadow-2xs hover:bg-zinc-50 transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Customer Feedback
        </button>
      );
    }
    return (
      <Link
        href={`/book/${restaurant.slug}`}
        className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 shadow-2xs hover:bg-zinc-50 transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Table Booking &amp; Live Waitlist
      </Link>
    );
  };

  if (!isDashboard && restaurant.publicReviewsEnabled === false) {
    return (
      <div className="min-h-screen bg-[#f8f7f4] px-4 py-8 text-zinc-900">
        <div className="mx-auto max-w-2xl space-y-5">
          <div>{renderBackButton()}</div>
          <div className="rounded-3xl border border-zinc-200 bg-white p-10 text-center shadow-xs">
            <MessageSquareHeart className="mx-auto h-9 w-9 text-zinc-300" />
            <h1 className="mt-3 text-lg font-bold text-zinc-900">
              {restaurant.name}
            </h1>
            <p className="mt-1 text-xs text-zinc-500">
              Customer reviews are currently private for this restaurant.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={
        isDashboard
          ? "space-y-6 text-zinc-900"
          : "min-h-screen bg-[#f8f7f4] px-4 py-8 text-zinc-900"
      }
    >
      <div className={isDashboard ? "space-y-6" : "mx-auto max-w-4xl space-y-6"}>
        {/* Top Back Bar (Public Only) */}
        {!isDashboard && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            {renderBackButton()}
          </div>
        )}

        {/* Hero Summary Card */}
        <div className="overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-xs">
          <div className="border-b border-zinc-100 bg-gradient-to-r from-zinc-900 via-zinc-900 to-zinc-800 px-6 py-6 text-white">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-400">
                  <Sparkles className="h-3.5 w-3.5" />
                  Verified Guest Feedback &amp; Reviews
                </p>
                <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">
                  {restaurant.name}
                </h1>
                {restaurant.description && (
                  <p className="mt-1 max-w-xl text-xs text-zinc-300">
                    {restaurant.description}
                  </p>
                )}
              </div>

              <div className="flex w-full sm:w-auto sm:min-w-[260px] items-center justify-between sm:justify-start gap-3 rounded-2xl border border-white/10 bg-white/10 px-4 py-3 backdrop-blur-xs">
                <div className="text-right">
                  <p className="text-3xl font-black leading-none text-amber-400">
                    <AnimatedCounter value={stats.count > 0 ? stats.average.toFixed(1) : "—"} />
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-300">
                    {stats.count} {stats.count === 1 ? "review" : "reviews"}
                  </p>
                </div>
                <div className="h-9 w-px bg-white/15" />
                <div className="space-y-1">
                  <RatingStars rating={stats.average} size="sm" />
                  {stats.recommendPercent !== null && (
                    <p className="text-[11px] font-semibold text-emerald-300">
                      {stats.recommendPercent}% would recommend
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Restaurant Contact, Dedicated Timings Row & Refresh Button */}
            <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-white/10 pt-3 text-xs text-zinc-300">
              <div className="space-y-1.5">
                {(restaurant.address || restaurant.phone) && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    {restaurant.address && (
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                          restaurant.address
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 hover:text-amber-300 hover:underline"
                      >
                        <MapPin className="h-3.5 w-3.5 text-amber-400" />
                        <span>{restaurant.address}</span>
                      </a>
                    )}
                    {restaurant.phone && (
                      <a
                        href={`tel:${restaurant.phone.replace(/[^\d+]/g, "")}`}
                        className="inline-flex items-center gap-1 hover:text-amber-300 hover:underline"
                      >
                        <Phone className="h-3.5 w-3.5 text-amber-400" />
                        <span>{restaurant.phone}</span>
                      </a>
                    )}
                  </div>
                )}
                {timingsLabel && (
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-amber-400" />
                      <span>{timingsLabel}</span>
                    </span>
                    {openNow !== null && (
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-bold",
                          openNow
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-rose-500/20 text-rose-300"
                        )}
                      >
                        {openNow ? "Open Now" : "Closed"}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="ml-auto flex items-center gap-2 shrink-0">
                {!isDashboard && (
                  <button
                    type="button"
                    onClick={() => setGuideOpen(true)}
                    className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/20 transition-colors cursor-pointer"
                    title="Page Guide (English / Roman Urdu)"
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                    Guide
                  </button>
                )}
                <button
                  type="button"
                  disabled={refreshing}
                  onClick={() => void handleRefresh(false)}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <RefreshCw
                    className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
                  />
                  {refreshing ? "Refreshing..." : "Refresh"}
                </button>
              </div>
            </div>
          </div>

          {/* Rating Distribution Bars */}
          <div className="grid grid-cols-1 gap-4 p-6 sm:grid-cols-5 sm:items-center">
            <div className="sm:col-span-2 flex items-center gap-3">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 border border-amber-200">
                <MessageSquareHeart className="h-7 w-7" />
              </div>
              <div>
                <p className="text-sm font-bold text-zinc-900">
                  Diner Satisfaction
                </p>
                <p className="text-xs text-zinc-500">
                  All feedback is submitted directly by seated table guests.
                </p>
              </div>
            </div>

            <div className="sm:col-span-3 space-y-1.5">
              {stats.distribution.map((row) => {
                const pct =
                  stats.count > 0
                    ? Math.round((row.count / stats.count) * 100)
                    : 0;
                return (
                  <div key={row.star} className="flex items-center gap-2 text-xs">
                    <span className="w-8 shrink-0 font-semibold text-zinc-700">
                      {row.star} ★
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-100">
                      <div
                        className="motion-fill h-full rounded-full bg-amber-400 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-10 shrink-0 text-right font-medium text-zinc-500">
                      {row.count}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Filter & Search Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "ALL", label: `All (${reviews.length})` },
                { id: 5, label: "5 ★" },
                { id: 4, label: "4 ★" },
                { id: 3, label: "3 ★" },
                { id: "LOW", label: "1–2 ★" },
              ] as const
            ).map((tab) => (
              <button
                key={String(tab.id)}
                type="button"
                onClick={() => {
                  setStarFilter(tab.id);
                  setCurrentPage(1);
                }}
                className={cn(
                  "rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                  starFilter === tab.id
                    ? "bg-zinc-900 text-white"
                    : "border border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-1 flex-wrap items-center justify-end gap-2 min-w-[220px]">
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search reviews, tags, guests..."
                className="h-9 w-full rounded-xl border border-zinc-200 bg-zinc-50 pl-8 pr-3 text-xs outline-none focus:border-amber-500 focus:bg-white"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as "NEWEST" | "HIGHEST" | "LOWEST");
                setCurrentPage(1);
              }}
              className="h-9 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 outline-none focus:border-amber-500"
            >
              <option value="NEWEST">Newest First</option>
              <option value="HIGHEST">Highest Rated</option>
              <option value="LOWEST">Lowest Rated</option>
            </select>
          </div>
        </div>

        {/* Reviews Grid */}
        {filteredReviews.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-zinc-300 bg-white p-12 text-center shadow-xs">
            <Utensils className="mx-auto h-8 w-8 text-zinc-300" />
            <p className="mt-3 text-sm font-bold text-zinc-800">
              No reviews match this filter
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              {reviews.length === 0
                ? "Be the first guest to share feedback after dining with us!"
                : "Try clearing your search or selecting a different star rating."}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[...(focusedReview ? [focusedReview] : []), ...paginatedReviews.filter((r) => r !== focusedReview)].map((rev) => {
              const initials = rev.guestName
                .split(" ")
                .filter(Boolean)
                .slice(0, 2)
                .map((p) => p[0]?.toUpperCase())
                .join("");

              const subScores = [
                { label: "Food", val: rev.foodRating },
                { label: "Service", val: rev.serviceRating },
                { label: "Ambience", val: rev.ambienceRating },
                { label: "Value", val: rev.valueRating },
              ].filter((s): s is { label: string; val: number } => s.val !== null);

              return (
                <article
                  key={rev.id}
                  className={cn("flex flex-col justify-between gap-3 rounded-2xl border bg-white p-5 shadow-xs transition-shadow hover:shadow-sm", rev === focusedReview ? "border-amber-500 ring-2 ring-amber-200" : "border-zinc-200")}
                >
                  <div className="space-y-3">
                    {/* Reviewer Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-xs font-bold text-amber-400">
                          {initials || "G"}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-zinc-900">
                            {rev.guestName}
                          </p>
                          <p className="text-[11px] text-zinc-500">
                            {rev.tableNumber
                              ? `Table ${rev.tableNumber} · `
                              : ""}
                            <TimeAgo date={rev.createdAt} />
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <RatingStars rating={rev.rating} />
                        <span className="text-[11px] font-bold text-amber-700">
                          {rev.rating}.0 / 5.0
                        </span>
                      </div>
                    </div>

                    {/* Written Comment */}
                    {rev.writtenComment ? (
                      <p className="rounded-xl bg-zinc-50/90 px-3.5 py-2.5 text-xs leading-relaxed text-zinc-700 border border-zinc-100">
                        &ldquo;{rev.writtenComment}&rdquo;
                      </p>
                    ) : (
                      <p className="text-xs italic text-zinc-400">
                        Rated without additional written comments.
                      </p>
                    )}

                    {/* Sub-category Ratings */}
                    {subScores.length > 0 && (
                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                        {subScores.map((sub) => (
                          <div
                            key={sub.label}
                            className="rounded-lg border border-zinc-100 bg-zinc-50 px-2 py-1.5 text-center"
                          >
                            <p className="text-[10px] font-medium text-zinc-500">
                              {sub.label}
                            </p>
                            <p className="text-xs font-bold text-zinc-900">
                              {sub.val}/5
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Tags & Recommendation Footer */}
                  {(rev.tags.length > 0 || rev.wouldRecommend !== null) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-2.5">
                      <div className="flex flex-wrap gap-1">
                        {rev.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>

                      {rev.wouldRecommend !== null && (
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
                            rev.wouldRecommend
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-rose-50 text-rose-700 border border-rose-200"
                          )}
                        >
                          {rev.wouldRecommend ? (
                            <>
                              <ThumbsUp className="h-3 w-3" />
                              Recommends
                            </>
                          ) : (
                            <>
                              <ThumbsDown className="h-3 w-3" />
                              Needs Work
                            </>
                          )}
                        </span>
                      )}
                    </div>
                  )}
                  {staffNote?.(rev.id)}
                </article>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {filteredReviews.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-xs shadow-xs">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-zinc-500">
                Showing{" "}
                <span className="font-semibold text-zinc-800">
                  {pageStart}–{pageEnd}
                </span>{" "}
                of{" "}
                <span className="font-semibold text-zinc-800">
                  {filteredReviews.length}
                </span>{" "}
                reviews
              </p>

              <select
                aria-label="Reviews per page"
                value={String(pageSize)}
                onChange={(e) => {
                  setPageSize(Number(e.target.value) || 6);
                  setCurrentPage(1);
                }}
                className="h-8 rounded-lg border border-zinc-200 bg-zinc-50 px-2 text-xs font-medium text-zinc-700 outline-none focus:border-amber-500"
              >
                {[4, 6, 8, 10, 12, 20].map((n) => (
                  <option key={n} value={String(n)}>
                    {n} / page
                  </option>
                ))}
              </select>
            </div>

            {totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage(Math.max(1, safePage - 1))}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>

                {nearbyPages(safePage, totalPages).map((page, i, shown) => (
                  <Fragment key={page}>
                    {i > 0 && page - shown[i - 1] > 1 && <span className="text-xs text-zinc-400">…</span>}
                    <button
                      type="button"
                      onClick={() => setCurrentPage(page)}
                      className={cn(
                        "inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-xs font-bold transition-colors cursor-pointer",
                        page === safePage
                          ? "bg-zinc-900 text-white"
                          : "border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                      )}
                    >
                      {page}
                    </button>
                  </Fragment>
                ))}

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() =>
                    setCurrentPage(Math.min(totalPages, safePage + 1))
                  }
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      <BilingualGuideModal
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        guide={PUBLIC_REVIEWS_GUIDE}
      />
    </div>
  );
}
