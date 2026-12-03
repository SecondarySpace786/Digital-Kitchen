"use client";

import React, { useState } from "react";
import { Award, Info, MessageSquareHeart, Star, ThumbsUp } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { cn, formatRelativeTime } from "@/lib/utils";

export interface GuestReviewItem {
  id: string;
  rating: number;
  comment: string | null;
  tableNumber: string | null;
  guestName: string;
  createdAt: string;
}

const MOOD_LABELS: Record<number, string> = {
  1: "Needs Improvement",
  2: "Below Expectations",
  3: "Good Experience",
  4: "Great Experience!",
  5: "Outstanding! Loved It!",
};

const QUICK_TAGS = [
  "Delicious Food",
  "Fast Service",
  "Friendly Staff",
  "Cozy Vibe",
  "Great Portions",
  "Clean Table",
  "Worth Every Penny",
  "Loved the Games",
];

function StarPicker({
  value,
  onChange,
  size = "md",
}: {
  value: number;
  onChange: (n: number) => void;
  size?: "sm" | "md";
}) {
  return (
    <div className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => onChange(n)}
          className="p-0.5 transition-transform active:scale-95"
        >
          <Star
            className={cn(
              size === "md" ? "h-7 w-7" : "h-4 w-4",
              n <= value
                ? "fill-amber-400 text-amber-500"
                : "text-zinc-300 hover:text-amber-300"
            )}
          />
        </button>
      ))}
    </div>
  );
}

export function GuestFeedbackPanel({
  slug,
  token,
  tableNumber,
  reviewStats,
  recentReviews,
  onRefresh,
}: {
  slug: string;
  token: string;
  tableNumber: string;
  reviewStats: { average: number; count: number };
  recentReviews: GuestReviewItem[];
  onRefresh: () => Promise<void>;
}) {
  const { toast } = useToast();
  const [rating, setRating] = useState(5);
  const [foodRating, setFoodRating] = useState(5);
  const [serviceRating, setServiceRating] = useState(5);
  const [ambienceRating, setAmbienceRating] = useState(5);
  const [valueRating, setValueRating] = useState(5);
  const [selectedTags, setSelectedTags] = useState<string[]>([
    "Delicious Food",
  ]);
  const [wouldRecommend, setWouldRecommend] = useState(true);
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [showEmailInfo, setShowEmailInfo] = useState(false);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch(`/api/public/r/${slug}/t/${token}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating,
          foodRating,
          serviceRating,
          ambienceRating,
          valueRating,
          tags: selectedTags,
          wouldRecommend,
          guestName: guestName.trim(),
          guestEmail: guestEmail.trim(),
          comment: comment.trim(),
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Feedback failed",
          description: payload?.error?.message ?? "Please check your inputs.",
        });
        return;
      }

      setComment("");
      await onRefresh();
      toast({
        variant: "success",
        title: "Thank you for your feedback!",
        description: payload.loyaltyPoints
          ? `+5 Loyalty Points earned! Total: ${payload.loyaltyPoints} pts.`
          : "Your review helps us improve every visit.",
      });
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Unable to submit feedback right now.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Restaurant Rating Banner */}
      <div className="flex items-center justify-between rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-white p-4 shadow-xs">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-amber-800">
            Guest Satisfaction
          </p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-black text-zinc-900">
              {reviewStats.count > 0 ? reviewStats.average.toFixed(1) : "New"}
            </span>
            <span className="text-xs text-zinc-500">
              ({reviewStats.count}{" "}
              {reviewStats.count === 1 ? "review" : "reviews"})
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1 rounded-xl bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-900">
          <Award className="h-4 w-4 text-amber-600" />
          +5 Loyalty Pts
        </div>
      </div>

      {/* Heavy Multi-Category Feedback Form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs"
      >
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900">
            <MessageSquareHeart className="h-4 w-4 text-amber-600" />
            Rate Your Table {tableNumber} Experience
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            Share detailed ratings across food, service, ambience &amp; value.
          </p>
        </div>

        {/* Overall Rating */}
        <div className="rounded-xl bg-zinc-50 p-3 text-center">
          <div className="flex justify-center">
            <StarPicker value={rating} onChange={setRating} size="md" />
          </div>
          <p className="mt-1.5 text-xs font-bold text-amber-700">
            {MOOD_LABELS[rating]}
          </p>
        </div>

        {/* Category Breakdown */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {[
            { label: "Food Quality", val: foodRating, set: setFoodRating },
            { label: "Service Speed", val: serviceRating, set: setServiceRating },
            { label: "Ambience & Cleanliness", val: ambienceRating, set: setAmbienceRating },
            { label: "Value for Money", val: valueRating, set: setValueRating },
          ].map((cat) => (
            <div
              key={cat.label}
              className="flex items-center justify-between rounded-xl border border-zinc-200 px-3 py-2"
            >
              <span className="text-xs font-semibold text-zinc-700">
                {cat.label}
              </span>
              <StarPicker value={cat.val} onChange={cat.set} size="sm" />
            </div>
          ))}
        </div>

        {/* Highlight Chips */}
        <div>
          <p className="text-xs font-semibold text-zinc-700">
            What stood out? (Select all that apply)
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {QUICK_TAGS.map((tag) => {
              const active = selectedTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                    active
                      ? "border-amber-600 bg-amber-600 text-white"
                      : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100"
                  )}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </div>

        {/* Recommend Toggle */}
        <div className="flex items-center justify-between rounded-xl border border-zinc-200 px-3 py-2.5">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-800">
            <ThumbsUp className="h-3.5 w-3.5 text-emerald-600" />
            Would you recommend us?
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setWouldRecommend(true)}
              className={cn(
                "rounded-lg px-3 py-1 text-xs font-semibold",
                wouldRecommend
                  ? "bg-emerald-600 text-white"
                  : "bg-zinc-100 text-zinc-600"
              )}
            >
              Yes
            </button>
            <button
              type="button"
              onClick={() => setWouldRecommend(false)}
              className={cn(
                "rounded-lg px-3 py-1 text-xs font-semibold",
                !wouldRecommend
                  ? "bg-rose-600 text-white"
                  : "bg-zinc-100 text-zinc-600"
              )}
            >
              No
            </button>
          </div>
        </div>

        {/* Comment & Guest Info */}
        <textarea
          rows={3}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Tell us about your favorite dish, waiter service, or anything we can make even better..."
          className="w-full rounded-xl border border-zinc-200 p-3 text-xs outline-none focus:border-amber-500"
        />

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            type="text"
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            required
            placeholder="Your name"
            className="rounded-xl border border-zinc-200 px-3 py-2 text-xs outline-none focus:border-amber-500"
          />
          <div className="space-y-1.5">
            <div className="relative flex items-center">
              <input
                type="email"
                value={guestEmail}
                onChange={(e) => setGuestEmail(e.target.value)}
                placeholder="Email for +5 loyalty pts (optional)"
                className="w-full rounded-xl border border-zinc-200 py-2 pl-3 pr-9 text-xs outline-none focus:border-amber-500"
              />
              <button
                type="button"
                onClick={() => setShowEmailInfo((prev) => !prev)}
                title="Why add your email?"
                aria-label="Why add your email?"
                aria-expanded={showEmailInfo}
                className="absolute right-2 inline-flex h-5 w-5 items-center justify-center rounded-full text-zinc-400 hover:bg-amber-50 hover:text-amber-600 transition-colors cursor-pointer"
              >
                <Info className="h-3.5 w-3.5" />
              </button>
            </div>
            {showEmailInfo && (
              <p className="rounded-lg border border-amber-200/80 bg-amber-50/70 px-2.5 py-1.5 text-[11px] leading-relaxed text-amber-900">
                Adding your email lets us count and save your loyalty points
                across visits. Without an email, we can&apos;t link points to
                your profile (completely optional).
              </p>
            )}
          </div>
        </div>

        <Button type="submit" className="w-full" isLoading={submitting}>
          Submit Detailed Feedback
        </Button>
      </form>

      {/* Recent Reviews Feed */}
      {recentReviews.length > 0 && (
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
            Recent Guest Reviews
          </h3>
          <div className="mt-3 space-y-2.5">
            {recentReviews.map((rev) => (
              <div
                key={rev.id}
                className="rounded-xl border border-zinc-100 bg-zinc-50 p-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-zinc-900">
                    {rev.guestName}
                    {rev.tableNumber ? ` · Table ${rev.tableNumber}` : ""}
                  </span>
                  <span className="flex items-center gap-0.5 font-bold text-amber-600">
                    {rev.rating}.0 <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                  </span>
                </div>
                {rev.comment && (
                  <p className="mt-1 text-zinc-600">{rev.comment}</p>
                )}
                <p className="mt-1 text-[10px] text-zinc-400">
                  {formatRelativeTime(rev.createdAt)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
