"use client";

import { requestProfileRefresh } from "@/app/common/lib/profile-events";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { Eye, EyeOff, LockKeyhole, Mail, Mic2, Network, PhoneCall, BarChart3 } from "lucide-react";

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
      <div className="login-orb login-orb-one" aria-hidden="true" />
      <div className="login-orb login-orb-two" aria-hidden="true" />
      <div className="login-orb login-orb-three" aria-hidden="true" />

      <section className="login-shell" aria-label="Hi & Hello sign in">
        <div className="login-story">
          <div className="login-story-content">
            <Image src="/hi-and-hello-logos/hi-hello-logo-nav.png" alt="Hi & Hello Interactions" width={420} height={106} className="login-logo" priority />
            <div className="login-copy">
              <p className="login-eyebrow">THE FUTURE OF CONVERSATION</p>
              <h1>AI Voice<br />Interaction OS</h1>
              <p>Automate calls, engage customers, and deliver smarter conversations at scale.</p>
            </div>
          </div>

          <div className="voice-visual" aria-hidden="true">
            <div className="sound-wave sound-wave-left"><i /><i /><i /><i /><i /></div>
            <div className="mic-tile"><Mic2 size={82} strokeWidth={1.7} /></div>
            <div className="sound-wave sound-wave-right"><i /><i /><i /><i /><i /></div>
            <div className="mic-platform" />
          </div>

          <div className="login-features">
            <div><PhoneCall size={21} /><span>AI Calling Agents</span></div>
            <div><Network size={21} /><span>Workflow Automation</span></div>
            <div><BarChart3 size={21} /><span>Insights &amp; Analytics</span></div>
          </div>
        </div>

        <div className="login-form-panel">
          <h2>Welcome back!</h2>
          <p className="login-subtitle">Sign in to your Hi &amp; Hello account</p>

          <form method="post" action="#" onSubmit={handleSubmit} className="login-form" autoComplete="off">
            <label htmlFor="email">Email <span>*</span></label>
            <div className="login-input-wrap">
              <Mail size={20} aria-hidden="true" />
              <input id="email" name="email" type="email" placeholder="Enter your email address" autoComplete="username" onChange={() => setError("")} required />
            </div>

            <label htmlFor="password">Password <span>*</span></label>
            <div className="login-input-wrap">
              <LockKeyhole size={20} aria-hidden="true" />
              <input id="password" name="password" type={showPassword ? "text" : "password"} placeholder="Enter your password" autoComplete="new-password" onChange={() => setError("")} required />
              <button type="button" className="password-toggle" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"}>
                {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </div>

            <button className="login-submit" type="submit" disabled={isLoading}>{isLoading ? "Signing in…" : "Log In"}</button>
            {error && <p className="login-feedback login-error" role="alert">{error} Check your saved credentials and try again.</p>}
          </form>
        </div>
      </section>
    </main>
  );
}
