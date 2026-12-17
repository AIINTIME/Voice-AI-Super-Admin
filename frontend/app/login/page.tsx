"use client";

import { requestProfileRefresh } from "@/app/common/lib/profile-events";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { ArrowRight, BarChart3, Eye, EyeOff, LoaderCircle, LockKeyhole, Mail, Network, PhoneCall, TriangleAlert } from "lucide-react";

// Decorative bar heights (percent) for the "Live AI Call" preview. Presentation only.
// Left side runs outer edge to centre; right side runs centre to outer edge.
const WAVE_LEFT = [5, 5, 6, 8, 12, 18, 26, 22, 36, 30, 46, 40, 58, 50, 72, 56, 38];
const WAVE_RIGHT = [36, 54, 68, 94, 100, 80, 62, 72, 50, 58, 40, 46, 32, 36, 24, 26, 16, 12, 8, 6, 5];

export default function LoginPage() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsLoading(true);
    const formData = new FormData(event.currentTarget);

    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8008"}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email: formData.get("email"), password: formData.get("password") }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.detail || "Unable to sign in. Please check your credentials.");
      sessionStorage.setItem("hi_hello_access_token", body.access_token);
      sessionStorage.setItem("hi_hello_last_activity", String(Date.now()));
      sessionStorage.setItem("hi_hello_last_refresh", String(Date.now()));
      // The top-right menu is already mounted (hidden) and failed its first fetch, which had no token. Make it fetch the profile again.
      requestProfileRefresh();
      router.replace("/super-admin");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to sign in.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="login-page">
      <svg className="login-bg" viewBox="0 0 1344 756" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
        <g className="login-curves" fill="none" stroke="#cfe6dc" strokeWidth="1.2">
          <path pathLength="1" d="M1090 0C1090 130 1200 150 1344 156" />
          <path pathLength="1" d="M1176 0C1176 90 1250 120 1344 128" opacity=".7" />
          <path pathLength="1" d="M0 520C110 520 170 600 170 756" />
          <path pathLength="1" d="M0 560C80 560 130 620 130 756" opacity=".7" />
          <path pathLength="1" d="M1170 756C1170 690 1230 650 1344 650" opacity=".8" />
        </g>
        <g className="login-plus" stroke="#bfdccf" strokeWidth="1.2">
          <path d="M1008 80v10M1003 85h10" />
          <path d="M1260 230v10M1255 235h10" />
          <path d="M1176 301v10M1171 306h10" />
          <path d="M167 454v10M162 459h10" />
          <path d="M84 525v10M79 530h10" />
          <path d="M336 668v10M331 673h10" />
          <path d="M1260 82v10M1255 87h10" />
        </g>
      </svg>

      <section className="login-shell" aria-label="Hi & Hello sign in">
        <div className="login-story">
          <Image src="/hi-and-hello-logos/hi-hello-logo-nav.png" alt="Hi & Hello Interactions" width={420} height={106} className="login-logo" priority />
          <div className="login-copy">
            <p className="login-eyebrow">THE FUTURE OF CONVERSATION</p>
            <h1>AI Voice <br />Interaction OS</h1>
            <p>Automate calls, engage customers, and deliver smarter conversations at scale.</p>
          </div>

          <div className="live-call" aria-hidden="true">
            <div className="live-call-wave">
              <div className="live-call-bars live-call-bars-left">
                {WAVE_LEFT.map((height, index) => <i key={index} style={{ height: `${height}%` }} />)}
              </div>
              <span className="live-call-mic">
                <svg width="30" height="36" viewBox="0 0 24 28" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                  <rect x="7.5" y="1.5" width="9" height="15" rx="4.5" fill="currentColor" stroke="none" />
                  <path d="M3 12.5a9 9 0 0 0 18 0" />
                  <path d="M12 21.5V26M7.5 26h9" />
                </svg>
              </span>
              <div className="live-call-bars live-call-bars-right">
                {WAVE_RIGHT.map((height, index) => <i key={index} style={{ height: `${height}%` }} />)}
              </div>
            </div>
          </div>

          <div className="login-features">
            <div><PhoneCall size={22} strokeWidth={1.7} /><span>AI Calling<br />Agents</span></div>
            <div><Network size={22} strokeWidth={1.7} /><span>Workflow<br />Automation</span></div>
            <div><BarChart3 size={22} strokeWidth={1.7} /><span>Insights &amp;<br />Analytics</span></div>
          </div>
        </div>

        <div className="login-form-panel">
          <div className="login-form-inner">
            <div className="login-mark-row" aria-hidden="true">
              <span className="login-mark">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
                  <rect x="9.2" y="10.6" width="5.6" height="4.4" rx="1" fill="currentColor" stroke="none" />
                  <path d="M10.4 10.6V9.4a1.6 1.6 0 0 1 3.2 0v1.2" />
                </svg>
              </span>
            </div>
            <span className="login-badge"><LockKeyhole size={11} aria-hidden="true" />ENTERPRISE PORTAL</span>
            <h2>Welcome back!</h2>
            <p className="login-subtitle">Sign in to your Hi &amp; Hello account</p>

            <form method="post" action="#" onSubmit={handleSubmit} className="login-form" autoComplete="off">
              <div className="login-field">
                <label htmlFor="email">Email <span aria-hidden="true">*</span></label>
                <div className="login-input-wrap">
                  <Mail size={17} aria-hidden="true" />
                  <input id="email" name="email" type="email" placeholder="Enter your email address" autoComplete="username" onChange={() => setError("")} aria-invalid={error ? true : undefined} required />
                </div>
              </div>

              <div className="login-field">
                <label htmlFor="password">Password <span aria-hidden="true">*</span></label>
                <div className="login-input-wrap">
                  <LockKeyhole size={17} aria-hidden="true" />
                  <input id="password" name="password" type={showPassword ? "text" : "password"} placeholder="Enter your password" autoComplete="new-password" onChange={() => setError("")} aria-invalid={error ? true : undefined} required />
                  <button type="button" className="password-toggle" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}>
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              {error && (
                <p className="login-alert" role="alert">
                  <TriangleAlert size={18} aria-hidden="true" />
                  <span>{error} Check your saved credentials and try again.</span>
                </p>
              )}

              <button className="login-submit" type="submit" disabled={isLoading} aria-busy={isLoading}>
                {isLoading ? <LoaderCircle size={18} className="login-spin" aria-hidden="true" /> : null}
                <span>{isLoading ? "Signing in…" : "Log In"}</span>
                {!isLoading && <ArrowRight size={18} aria-hidden="true" />}
              </button>
            </form>

            <p className="login-secure"><LockKeyhole size={12} aria-hidden="true" />Authorised users only.</p>
          </div>
        </div>
      </section>
    </main>
  );
}
