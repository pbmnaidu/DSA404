"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  Bell,
  BookOpen,
  BrainCircuit,
  Check,
  ChevronDown,
  Flame,
  Lightbulb,
  Lock,
  Menu,
  Monitor,
  Route,
  Scale,
  Smartphone,
  Sparkles,
  Target,
  Trophy,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { usePWAInstall } from "@/hooks/usePWAInstall";
import { enableGuestMode } from "@/lib/guest-data";
import { Button } from "@/components/ui/button";
import { ChromeInstallModal } from "@/components/ChromeInstallModal";
import { DSA404Logo } from "@/components/DSA404Logo";
import { InstallApkSection } from "@/components/InstallApkSection";
import { LegalDisclaimerModal } from "@/components/LegalDisclaimerModal";
import { useThemeCustomizer } from "./theme-customizer-context";

const features = [
  { icon: Route, eyebrow: "7-stage roadmap", title: "A path you can see.", copy: "Move through foundations, patterns, trees, graphs and dynamic programming in a deliberate order." },
  { icon: Target, eyebrow: "Daily mission", title: "One focused session.", copy: "Open the app and know exactly which topic and problems deserve your attention today." },
  { icon: Lightbulb, eyebrow: "AI hints", title: "Help without spoilers.", copy: "Get a nudge toward the right idea, then keep ownership of the solution." },
  { icon: BarChart3, eyebrow: "Progress", title: "See the habit forming.", copy: "Keep streaks, review work and meaningful progress visible in one place." },
];

const stages = [
  "Foundations & Arrays",
  "Two Pointers & Windows",
  "Lists, Stacks & Queues",
  "Trees & Binary Search",
  "Graphs & Networks",
  "Dynamic Programming",
];

const faqs = [
  ["Is this suitable for beginners?", "Yes. Start with the roadmap, choose a comfortable pace, and progress one small session at a time."],
  ["Can I try it without an account?", "Yes. Guest Mode lets you explore the platform before you decide to create an account."],
  ["Does it help with revision?", "Yes. Mark important problems for review and use reminders to keep patterns fresh."],
  ["Does it work with coding platforms?", "Curated problems link to supported coding platforms, while DSA404 keeps your plan and progress together."],
] as const;

function MissionPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[520px] rounded-[40px] border border-white/35 bg-white/14 p-3 shadow-[var(--glass-shadow-dark)] backdrop-blur-2xl rise-in">
      <div className="rounded-[30px] border border-white/20 bg-[var(--cobalt)] p-5 text-white sm:p-6">
        <div className="mb-7 flex items-center justify-between gap-4">
          <div><p className="font-label text-[10px] uppercase text-white/70">Wednesday · Day 22</p><h2 className="mt-1 text-xl font-bold tracking-tight">Today&apos;s mission</h2></div>
          <span className="glass-icon-tile size-11 rounded-2xl text-[var(--sun)]"><Target className="size-5" aria-hidden="true" /></span>
        </div>
        <div className="rounded-[24px] border border-white/25 bg-white/12 p-4">
          <div className="flex items-center justify-between gap-3"><span className="font-label text-[10px] uppercase text-[var(--sun)]">Arrays &amp; hashing</span><span className="rounded-full bg-[var(--sun)] px-2.5 py-1 font-label text-[10px] text-[var(--ink)]">2 / 4 done</span></div>
          <div className="mt-4 space-y-2.5">
            {["Two Sum", "Valid Anagram", "Group Anagrams"].map((problem, index) => (
              <div key={problem} className="flex min-h-11 items-center gap-3 rounded-2xl bg-white/10 px-3">
                <span className={`grid size-5 place-items-center rounded-md ${index < 2 ? "bg-[var(--sun)] text-[var(--ink)]" : "border border-white/55"}`}>{index < 2 && <Check className="size-3.5" strokeWidth={2.5} aria-hidden="true" />}</span>
                <span className={`flex-1 text-sm font-medium ${index < 2 ? "text-white/65 line-through" : "text-white"}`}>{problem}</span><span className="font-label text-[10px] text-white/60">{index === 2 ? "MED" : "EASY"}</span>
              </div>
            ))}
          </div>
          <div className="mt-5 h-2 overflow-hidden rounded-full bg-white/15"><div className="h-full w-1/2 rounded-full bg-[var(--sun)]" /></div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3"><div className="rounded-2xl bg-white/10 px-4 py-3"><p className="font-label text-[10px] text-white/60">CURRENT STREAK</p><p className="mt-1 flex items-center gap-1.5 text-xl font-bold"><Flame className="size-4 text-[var(--sun)]" aria-hidden="true" /> 7 days</p></div><div className="rounded-2xl bg-white/10 px-4 py-3"><p className="font-label text-[10px] text-white/60">PRACTICE THIS WEEK</p><p className="mt-1 text-xl font-bold">12 solved</p></div></div>
      </div>
      <div className="absolute -right-4 -top-5 hidden items-center gap-2 rounded-full border border-white/35 bg-white/15 px-3 py-2 text-sm font-semibold text-white shadow-[var(--glass-shadow-dark)] backdrop-blur-xl sm:flex float-chip"><span className="grid size-7 place-items-center rounded-xl bg-white/15"><Lightbulb className="size-4 text-[var(--sun)]" aria-hidden="true" /></span>AI hints</div>
      <div className="absolute -bottom-5 -left-3 hidden items-center gap-2 rounded-full border border-white/35 bg-white/15 px-3 py-2 text-sm font-semibold text-white shadow-[var(--glass-shadow-dark)] backdrop-blur-xl sm:flex float-chip-delayed"><span className="grid size-7 place-items-center rounded-xl bg-white/15"><Trophy className="size-4 text-[var(--sun)]" aria-hidden="true" /></span>Contest alerts</div>
    </div>
  );
}

function LandingFaq() {
  const [openIndex, setOpenIndex] = useState(0);
  return (
    <section id="faq" className="relative z-10 -mt-12 rounded-t-[56px] bg-[var(--sky)] px-5 pb-24 pt-24 sm:px-8">
      <div className="mx-auto max-w-[860px]"><div className="mb-10 text-center"><p className="font-label text-xs uppercase text-[var(--blue)]">Clear answers</p><h2 className="mt-3 text-3xl font-bold tracking-tight text-[var(--ink)] sm:text-4xl">A plan should feel simple.</h2></div>
        <div className="space-y-3">{faqs.map(([question, answer], index) => { const isOpen = openIndex === index; return <div key={question} className="glass-light overflow-hidden rounded-[24px]"><button type="button" onClick={() => setOpenIndex(isOpen ? -1 : index)} className="flex min-h-14 w-full items-center justify-between gap-5 px-5 py-3 text-left text-base font-semibold text-[var(--ink)] sm:px-6" aria-expanded={isOpen}>{question}<ChevronDown className={`size-5 shrink-0 text-[var(--blue)] transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden="true" /></button>{isOpen && <p className="border-t border-[var(--border)] px-5 py-4 text-sm leading-6 text-[var(--mu)] sm:px-6">{answer}</p>}</div>; })}</div>
      </div>
    </section>
  );
}

export default function LandingPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { promptInstall, isModalOpen, setIsModalOpen, isIOS, isStandalone } = usePWAInstall();
  const { forceView, applyView } = useThemeCustomizer();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isLegalModalOpen, setIsLegalModalOpen] = useState(false);
  const [isDemoLoading, setIsDemoLoading] = useState(false);

  const handleEnterDemo = useCallback(() => {
    if (isDemoLoading) return;
    setIsDemoLoading(true);
    enableGuestMode();
    toast.success("Welcome to Demo Mode! 🎉", { description: "Directly logging into Alex Rivera's account..." });
    window.location.href = "/today";
  }, [isDemoLoading]);

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    const isClosedOnboarding = searchParams.get("onboarding") === "closed";
    if (user && !isClosedOnboarding) router.replace("/today");
  }, [user, router]);

  return (
    <div className="min-h-dvh overflow-x-clip bg-[var(--sky)] text-[var(--ink)]">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-5 focus:top-5 focus:z-[100] focus:rounded-full focus:bg-[var(--sun)] focus:px-5 focus:py-3 focus:text-sm focus:font-semibold focus:text-[var(--ink)]">Skip to content</a>
      <section className="relative overflow-hidden rounded-b-[56px] bg-[var(--cobalt)] text-white">
        <div className="pointer-events-none absolute -left-32 top-36 size-80 rounded-full bg-[var(--blob-blue)] blur-3xl opacity-80 blob-drift" /><div className="pointer-events-none absolute -right-28 -top-28 size-[430px] rounded-full bg-[var(--blob-sky)] opacity-60 blur-2xl blob-drift-delayed" /><div className="pointer-events-none absolute right-[14%] top-1/3 size-32 rounded-full border-[18px] border-white/15" />
        <header className="relative z-20 mx-auto flex h-20 max-w-[1160px] items-center justify-between px-5 sm:px-8">
          <Link href="/" className="flex items-center gap-2.5 rounded-xl focus-visible:outline-none"><DSA404Logo size={43} className="shrink-0" /><span className="font-display text-lg font-bold tracking-tight">DSA⁴⁰⁴</span></Link>
          <nav className="hidden items-center gap-2 lg:flex" aria-label="Landing navigation"><a href="#roadmap" className="rounded-full px-4 py-3 text-sm font-medium text-white/88 hover:bg-white/10 hover:text-white">Roadmap</a><a href="#features" className="rounded-full px-4 py-3 text-sm font-medium text-white/88 hover:bg-white/10 hover:text-white">Features</a><a href="#faq" className="rounded-full px-4 py-3 text-sm font-medium text-white/88 hover:bg-white/10 hover:text-white">FAQ</a></nav>
          <div className="flex items-center gap-2 sm:gap-3">
            {!isStandalone && <Button onClick={promptInstall} variant="secondary" size="sm" className="hidden text-white md:inline-flex"><Monitor className="size-4" aria-hidden="true" /> Install</Button>}
            <Link href="/auth?mode=signin" className="hidden min-h-11 items-center rounded-full px-4 text-sm font-semibold text-white hover:bg-white/10 sm:inline-flex">Log in</Link><Button asChild size="sm" className="hidden sm:inline-flex"><Link href="/auth?mode=signup">Register</Link></Button>
            <Button suppressHydrationWarning onClick={() => applyView(forceView === "desktop" ? "auto" : "desktop")} variant="secondary" size="icon" className="hidden text-white md:inline-flex" title={forceView === "desktop" ? "Switch to Mobile View" : "Switch to Desktop View"} aria-label={forceView === "desktop" ? "Switch to Mobile View" : "Switch to Desktop View"}>{forceView === "desktop" ? <Smartphone className="size-4" aria-hidden="true" /> : <Monitor className="size-4" aria-hidden="true" />}</Button>
            <Button variant="secondary" size="icon" className="text-white lg:hidden" onClick={() => setIsMobileMenuOpen((open) => !open)} aria-label={isMobileMenuOpen ? "Close navigation" : "Open navigation"} aria-expanded={isMobileMenuOpen}>{isMobileMenuOpen ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}</Button>
          </div>
        </header>
        {isMobileMenuOpen && <nav className="relative z-20 mx-5 mb-5 grid gap-1 rounded-[28px] border border-white/25 bg-white/14 p-3 backdrop-blur-xl lg:hidden" aria-label="Mobile landing navigation"><a href="#roadmap" onClick={() => setIsMobileMenuOpen(false)} className="min-h-11 rounded-2xl px-4 py-3 text-sm font-semibold hover:bg-white/10">Roadmap</a><a href="#features" onClick={() => setIsMobileMenuOpen(false)} className="min-h-11 rounded-2xl px-4 py-3 text-sm font-semibold hover:bg-white/10">Features</a><a href="#faq" onClick={() => setIsMobileMenuOpen(false)} className="min-h-11 rounded-2xl px-4 py-3 text-sm font-semibold hover:bg-white/10">FAQ</a><Link href="/auth?mode=signin" className="min-h-11 rounded-2xl px-4 py-3 text-sm font-semibold hover:bg-white/10">Log in</Link><Button onClick={() => { setIsMobileMenuOpen(false); handleEnterDemo(); }} className="mt-1 w-full">Try as guest</Button></nav>}
        <main id="main-content"><div className="relative z-10 mx-auto grid max-w-[1160px] gap-12 px-5 pb-28 pt-12 sm:px-8 lg:grid-cols-[1fr_0.94fr] lg:items-center lg:gap-16 lg:pb-36 lg:pt-20">
          <div className="max-w-[620px]"><div className="rise-in inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/12 px-3 py-2 text-sm font-semibold text-white backdrop-blur-xl"><span className="grid size-6 place-items-center rounded-full bg-[var(--sun)] text-[var(--ink)]"><BookOpen className="size-3.5" aria-hidden="true" /></span>Made for B.Tech students</div><h1 className="rise-in-delay-1 mt-6 text-balance text-4xl font-bold leading-[1.04] tracking-[-0.035em] sm:text-5xl lg:text-6xl">Build the DSA skills you need. <span className="text-[var(--sun)]">One focused session at a time.</span></h1><p className="rise-in-delay-2 mt-6 max-w-[560px] text-base leading-7 text-white/88 sm:text-lg">A daily Data Structures and Algorithms plan with a roadmap, thoughtful hints, problem practice and proof of your progress.</p><div className="rise-in-delay-3 mt-8 flex flex-col gap-3 sm:flex-row"><Button asChild size="lg" className="w-full sm:w-auto"><Link href="/auth?mode=signup">Create account <ArrowRight className="size-4" aria-hidden="true" /></Link></Button><Button onClick={handleEnterDemo} variant="secondary" size="lg" className="w-full text-white sm:w-auto" disabled={isDemoLoading}>{isDemoLoading ? "Opening demo…" : "Try as guest"}</Button></div><div className="rise-in-delay-3 mt-10 flex flex-wrap items-center gap-x-6 gap-y-3 font-label text-xs text-white/76"><span className="flex items-center gap-2"><Check className="size-4 text-[var(--sun)]" aria-hidden="true" />7-stage roadmap</span><span className="flex items-center gap-2"><Check className="size-4 text-[var(--sun)]" aria-hidden="true" />Hints, not spoilers</span><span className="flex items-center gap-2"><Check className="size-4 text-[var(--sun)]" aria-hidden="true" />Free to explore</span></div></div>
          <MissionPreview />
        </div></main>
      </section>
      <section className="relative z-10 -mt-12 rounded-t-[56px] bg-[var(--sky)] px-5 pb-28 pt-24 sm:px-8"><div className="mx-auto grid max-w-[1160px] gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-center"><div><p className="font-label text-xs uppercase text-[var(--blue)]">Why create an account?</p><h2 className="mt-3 text-balance text-3xl font-bold leading-tight tracking-[-0.03em] text-[var(--ink)] sm:text-4xl">Guests can look around. An account makes it yours.</h2><p className="mt-5 max-w-[520px] text-base leading-7 text-[var(--mu)]">Keep your completed work, streaks, daily mission and reminders in a learning system that remembers where you left off.</p><Button asChild variant="outline" size="lg" className="mt-7"><Link href="/auth?mode=signup">Create account <ArrowRight className="size-4" aria-hidden="true" /></Link></Button></div><div className="glass-light rounded-[40px] p-4 sm:p-6">{["Browse the roadmap and demo", "Progress and streaks saved", "A daily mission for you", "AI tutor hints"].map((item, index) => <div key={item} className="flex min-h-16 items-center gap-4 border-b border-[var(--border)] py-3 last:border-0"><span className={`grid size-11 shrink-0 place-items-center rounded-2xl ${index === 0 ? "bg-[var(--blue)] text-white" : "bg-white text-[var(--mu)] shadow-sm"}`}>{index === 0 ? <Check className="size-5" aria-hidden="true" /> : <Lock className="size-4" aria-hidden="true" />}</span><div className="min-w-0 flex-1"><p className="font-semibold text-[var(--ink)]">{item}</p><p className="mt-0.5 text-sm text-[var(--mu)]">{index === 0 ? "Look around before you commit." : "Available with an account."}</p></div><span className="font-label text-[10px] text-[var(--blue)]">{index === 0 ? "GUEST OK" : "ACCOUNT"}</span></div>)}</div></div></section>
      <section id="features" className="relative z-20 -mt-14 rounded-t-[56px] bg-[var(--cobalt)] px-5 py-24 text-white sm:px-8"><div className="pointer-events-none absolute left-1/2 top-0 size-72 -translate-x-1/2 rounded-full bg-[var(--blob-sky)] opacity-30 blur-3xl" /><div className="relative mx-auto max-w-[1160px]"><div className="max-w-[640px]"><p className="font-label text-xs uppercase text-[var(--sun)]">A smaller, clearer system</p><h2 className="mt-3 text-balance text-3xl font-bold tracking-[-0.03em] sm:text-4xl">Everything you need to build consistency.</h2><p className="mt-4 max-w-[560px] text-base leading-7 text-white/84">A practical loop: know what to study, solve with intent, save what matters and return at the right time.</p></div><div className="mt-10 grid gap-4 sm:grid-cols-2">{features.map(({ eyebrow, title, copy, icon: Icon }) => <article key={title} className="glass-dark rounded-[32px] p-6 sm:p-7"><span className="glass-icon-tile text-[var(--sun)]"><Icon className="size-6" strokeWidth={1.9} aria-hidden="true" /></span><p className="mt-6 font-label text-[10px] uppercase text-[var(--sun)]">{eyebrow}</p><h3 className="mt-2 text-xl font-bold">{title}</h3><p className="mt-3 max-w-[440px] text-sm leading-6 text-white/78">{copy}</p></article>)}</div></div></section>
      <section id="roadmap" className="relative z-30 -mt-14 rounded-t-[56px] bg-[var(--sky)] px-5 py-24 sm:px-8"><div className="mx-auto grid max-w-[1160px] gap-12 lg:grid-cols-[1fr_0.9fr] lg:items-center"><div><p className="font-label text-xs uppercase text-[var(--blue)]">The roadmap</p><h2 className="mt-3 text-balance text-3xl font-bold tracking-[-0.03em] text-[var(--ink)] sm:text-4xl">Learn in an order that makes sense.</h2><p className="mt-5 max-w-[560px] text-base leading-7 text-[var(--mu)]">Start with the patterns that give later concepts somewhere to stand. Each stage is a visible part of a larger plan, not another disconnected list.</p><div className="mt-8 flex flex-wrap gap-3"><Button asChild variant="outline" size="lg"><Link href="/auth?mode=signup">See your roadmap <ArrowRight className="size-4" aria-hidden="true" /></Link></Button><Button onClick={handleEnterDemo} variant="ghost" size="lg" className="text-[var(--blue)]" disabled={isDemoLoading}>Explore the demo</Button></div></div><div className="grid gap-3">{stages.map((stage, index) => <div key={stage} className="glass-light flex min-h-16 items-center gap-4 rounded-[24px] px-4 py-3 sm:px-5"><span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[var(--blue)] font-label text-xs font-medium text-white">0{index + 1}</span><span className="flex-1 font-semibold text-[var(--ink)]">{stage}</span><ArrowRight className="size-4 text-[var(--blue)]" aria-hidden="true" /></div>)}</div></div></section>
      <section className="relative z-40 -mt-14 rounded-t-[56px] bg-[var(--cobalt)] px-5 py-24 text-white sm:px-8"><div className="mx-auto grid max-w-[1160px] gap-12 lg:grid-cols-[0.88fr_1.12fr] lg:items-center"><div className="order-2 lg:order-1"><div className="glass-dark rounded-[40px] p-6 sm:p-8"><div className="flex items-center justify-between gap-4"><div><p className="font-label text-[10px] text-white/65">YOUR CONSISTENCY</p><p className="mt-1 text-3xl font-bold">14 day streak</p></div><span className="glass-icon-tile text-[var(--sun)]"><Flame className="size-6" aria-hidden="true" /></span></div><div className="mt-8 grid grid-cols-7 gap-1.5">{Array.from({ length: 42 }, (_, index) => <span key={index} className="size-3 rounded-[4px] bg-white/15" style={{ opacity: index % 5 === 0 ? 0.42 : 0.85 }} aria-hidden="true" />)}</div><div className="mt-8 grid grid-cols-2 gap-3"><div className="rounded-2xl bg-white/10 p-4"><p className="font-label text-[10px] text-white/65">THIS WEEK</p><p className="mt-1 text-xl font-bold">12 solved</p></div><div className="rounded-2xl bg-white/10 p-4"><p className="font-label text-[10px] text-white/65">IN REVIEW</p><p className="mt-1 text-xl font-bold">6 saved</p></div></div></div></div><div className="order-1 lg:order-2"><p className="font-label text-xs uppercase text-[var(--sun)]">Progress that stays useful</p><h2 className="mt-3 text-balance text-3xl font-bold tracking-[-0.03em] sm:text-4xl">A clearer view of the work you&apos;re putting in.</h2><p className="mt-5 max-w-[560px] text-base leading-7 text-white/84">Keep an honest record of practice, revision and streaks. When you need to step away, the backlog gives you a simple way back in.</p><div className="mt-7 grid gap-3 sm:grid-cols-2"><Link href="/settings" className="glass-dark rounded-[24px] p-4 hover:bg-white/20"><Bell className="size-5 text-[var(--sun)]" aria-hidden="true" /><p className="mt-4 font-semibold">Reminders</p><p className="mt-1 text-sm text-white/75">Set a routine that fits your week.</p></Link><Link href="/profile" className="glass-dark rounded-[24px] p-4 hover:bg-white/20"><BrainCircuit className="size-5 text-[var(--sun)]" aria-hidden="true" /><p className="mt-4 font-semibold">Public profile</p><p className="mt-1 text-sm text-white/75">Share your progress when you&apos;re ready.</p></Link></div></div></div></section>
      <LandingFaq />
      <section className="relative z-20 -mt-14 rounded-t-[56px] bg-[var(--cobalt)] px-5 py-24 text-white sm:px-8"><div className="mx-auto grid max-w-[1160px] gap-12 lg:grid-cols-[1fr_0.9fr] lg:items-center"><div><p className="font-label text-xs uppercase text-[var(--sun)]">Ready when you are</p><h2 className="mt-3 max-w-[680px] text-balance text-4xl font-bold tracking-[-0.04em] sm:text-5xl">Give your next DSA session a clear place to start.</h2><p className="mt-5 max-w-[570px] text-base leading-7 text-white/84">Create an account to save your roadmap and progress, or look around in Guest Mode first.</p><div className="mt-8 flex flex-col gap-3 sm:flex-row"><Button asChild size="lg" className="w-full sm:w-auto"><Link href="/auth?mode=signup">Create account <ArrowRight className="size-4" aria-hidden="true" /></Link></Button><Button onClick={handleEnterDemo} variant="secondary" size="lg" className="w-full text-white sm:w-auto" disabled={isDemoLoading}>Try as guest</Button></div></div><div className="glass-dark rounded-[40px] p-7 sm:p-8"><DSA404Logo size={62} className="mb-7" /><p className="font-label text-xs uppercase text-[var(--sun)]">DSA404</p><p className="mt-3 text-2xl font-bold">A daily practice system built around your next step.</p><div className="mt-7 flex items-center gap-3 text-sm text-white/78"><Sparkles className="size-5 text-[var(--sun)]" aria-hidden="true" />A roadmap, mission and memory for your DSA work.</div></div></div></section>
      <InstallApkSection />
      <footer className="relative z-30 -mt-14 rounded-t-[56px] bg-[var(--ink)] px-5 pb-10 pt-20 text-white sm:px-8"><div className="mx-auto max-w-[1160px]"><div className="flex flex-col justify-between gap-8 border-b border-white/15 pb-8 sm:flex-row sm:items-start"><div><DSA404Logo size={46} /><p className="mt-4 max-w-xs text-sm leading-6 text-white/68">A structured learning companion for your Data Structures and Algorithms practice.</p></div><div className="flex flex-wrap gap-x-6 gap-y-3 text-sm font-medium"><a href="#roadmap" className="hover:text-[var(--sun)]">Roadmap</a><a href="#features" className="hover:text-[var(--sun)]">Features</a><a href="#faq" className="hover:text-[var(--sun)]">FAQ</a><Link href="/auth?mode=signin" className="hover:text-[var(--sun)]">Log in</Link><Link href="/auth?mode=signup" className="hover:text-[var(--sun)]">Register</Link></div></div><div className="flex flex-col gap-4 pt-7 text-xs text-white/60 sm:flex-row sm:items-center sm:justify-between"><p>© {new Date().getFullYear()} DSA⁴⁰⁴. Independent educational progress companion.</p><button onClick={() => setIsLegalModalOpen(true)} className="inline-flex min-h-11 items-center gap-2 self-start font-semibold text-white hover:text-[var(--sun)]"><Scale className="size-4" aria-hidden="true" />Legal &amp; attribution</button></div></div></footer>
      <LegalDisclaimerModal open={isLegalModalOpen} onOpenChange={setIsLegalModalOpen} />
      <ChromeInstallModal open={isModalOpen} onOpenChange={setIsModalOpen} isIOS={isIOS} isStandalone={isStandalone} />
    </div>
  );
}
