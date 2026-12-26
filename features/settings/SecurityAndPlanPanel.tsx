"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Crown,
  Eye,
  EyeOff,
  KeyRound,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/ToastProvider";
import { AnimatedCounter } from "@/components/motion/AnimatedCounter";

export interface SubscriptionPlanInfo {
  tier: string;
  status: string;
  tablesCount: number;
  staffCount: number;
  menuItemsCount: number;
  ordersCount: number;
}

export function SecurityAndPlanPanel({
  plan,
}: {
  plan: SubscriptionPlanInfo;
}) {
  const { toast } = useToast();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [updating, setUpdating] = useState(false);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast({
        variant: "error",
        title: "Password too short",
        description: "New password must be at least 6 characters.",
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      toast({
        variant: "error",
        title: "Passwords do not match",
        description: "Please confirm your new password accurately.",
      });
      return;
    }

    setUpdating(true);
    try {
      const res = await fetch("/api/account/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const body = await res.json();
      if (!res.ok) {
        toast({
          variant: "error",
          title: "Password update failed",
          description: body?.error?.message ?? "Please check your current password.",
        });
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast({
        variant: "success",
        title: "Password updated",
        description: "Your account password has been changed securely.",
      });
    } catch {
      toast({
        variant: "error",
        title: "Network error",
        description: "Unable to update password right now.",
      });
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Subscription & Plan Info */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-3">
          <div className="flex items-center gap-2">
            <Crown className="h-4 w-4 text-amber-600" />
            <div>
              <h3 className="text-sm font-bold text-zinc-900">
                Subscription &amp; Plan Overview
              </h3>
              <p className="text-xs text-zinc-500">
                Your TableOS SaaS license tier and live workspace usage.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="warning">{plan.tier}</Badge>
            <Badge variant={plan.status === "ACTIVE" ? "success" : "info"}>
              {plan.status}
            </Badge>
          </div>
        </div>

        <div className="motion-stagger grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3">
            <p className="text-[11px] font-medium text-zinc-500">Active Tables</p>
            <p className="mt-1 text-lg font-bold text-zinc-900">
              <AnimatedCounter value={plan.tablesCount} />
            </p>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3">
            <p className="text-[11px] font-medium text-zinc-500">Staff Accounts</p>
            <p className="mt-1 text-lg font-bold text-zinc-900">
              <AnimatedCounter value={plan.staffCount} />
            </p>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3">
            <p className="text-[11px] font-medium text-zinc-500">Menu Dishes</p>
            <p className="mt-1 text-lg font-bold text-zinc-900">
              <AnimatedCounter value={plan.menuItemsCount} />
            </p>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3">
            <p className="text-[11px] font-medium text-zinc-500">Total Orders</p>
            <p className="mt-1 text-lg font-bold text-zinc-900">
              <AnimatedCounter value={plan.ordersCount} />
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs">
          <span className="flex items-center gap-2 font-medium text-amber-900">
            <Sparkles className="h-4 w-4 text-amber-600" />
            Ready to scale across multiple branches or unlock white-label branding?
          </span>
          <Link
            href="/dashboard/about"
            className="inline-flex h-8 items-center rounded-lg bg-zinc-900 px-3 text-xs font-semibold text-amber-400 hover:bg-zinc-800 transition-colors"
          >
            View Plans &amp; Features
          </Link>
        </div>
      </section>

      {/* Security & Change Password */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2 border-b border-zinc-100 pb-3">
          <ShieldCheck className="h-4 w-4 text-amber-700" />
          <div>
            <h3 className="text-sm font-bold text-zinc-900">
              Security &amp; Account Password
            </h3>
            <p className="text-xs text-zinc-500">
              Update your account password. Staff quick-switch accounts can be managed from the Staff section.
            </p>
          </div>
        </div>

        <form onSubmit={handlePasswordChange} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Input
              label="Current Password"
              type={showPass ? "text" : "password"}
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="••••••••"
              rightElement={
                <button
                  type="button"
                  onClick={() => setShowPass((p) => !p)}
                  className="text-zinc-400 hover:text-zinc-700 cursor-pointer"
                  aria-label="Toggle password visibility"
                >
                  {showPass ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              }
            />
            <Input
              label="New Password"
              type={showPass ? "text" : "password"}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Min 6 characters"
            />
            <Input
              label="Confirm New Password"
              type={showPass ? "text" : "password"}
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repeat new password"
            />
          </div>

          <div className="flex justify-end">
            <Button
              type="submit"
              size="sm"
              variant="outline"
              isLoading={updating}
              leftIcon={<KeyRound className="h-3.5 w-3.5" />}
            >
              Update Password
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
