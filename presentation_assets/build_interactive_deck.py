"""
Build Blanket_Run_Interactive_Deck.html — a self-contained, studio-grade interactive
visual presentation designed to sit alongside the live Blanket Run website.
"""
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_HTML = os.path.join(ROOT, "Blanket_Run_Interactive_Deck.html")

HTML = r"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Blanket Run — Interactive Presentation Lab</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
<style>
  :root {
    --primary: #ea7b24;
    --primary-hover: #d56b17;
    --primary-soft: #f7ebdf;
    --primary-text: #8a3e05;
    --secondary: #f8cb46;
    --secondary-soft: #fff6db;
    --sage: #3b9e5c;
    --sage-bg: #eaf5ee;
    --sage-text: #236b3b;
    --bg: #faf6f1;
    --surface: #ffffff;
    --ink: #1e1b18;
    --muted: #726a62;
    --outline: #efe8df;
    --outline-strong: #d9cfc3;
    --error: #ba1a1a;
    --error-bg: #ffedea;
    --error-border: #f3c4bc;
    --info: #1e5b8c;
    --info-bg: #ebf3fa;
    --radius: 16px;
    --radius-lg: 22px;
    --shadow: 0 12px 32px rgba(30, 27, 24, 0.08);
    --shadow-sm: 0 4px 14px rgba(30, 27, 24, 0.06);
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    height: 100%; width: 100%;
    font-family: 'Plus Jakarta Sans', 'Segoe UI', system-ui, sans-serif;
    background: var(--bg); color: var(--ink);
    overflow: hidden;
    -webkit-font-smoothing: antialiased;
  }
  code, .mono { font-family: 'Consolas', ui-monospace, SFMono-Regular, monospace; }

  /* Top Navigation Chrome */
  .topbar {
    position: fixed; top: 0; left: 0; right: 0; height: 60px; z-index: 40;
    background: rgba(250, 246, 241, 0.92); backdrop-filter: blur(12px);
    border-bottom: 1px solid var(--outline);
    display: flex; align-items: center; justify-content: space-between;
    padding: 0 22px; gap: 12px;
  }
  .brand { display: flex; align-items: center; gap: 10px; font-weight: 800; font-size: 15px; white-space: nowrap; }
  .brand-logo { width: 32px; height: 32px; border-radius: 10px; object-fit: cover; }
  .live-pill {
    display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px;
    background: var(--sage-bg); color: var(--sage-text); font-size: 11px; font-weight: 700;
  }
  .live-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--sage); animation: pulse 2s infinite; }
  @keyframes pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.45; transform: scale(1.3); } }

  .nav-pills { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; }
  .nav-pills::-webkit-scrollbar { display: none; }
  .pill {
    border: 1px solid transparent; background: transparent; color: var(--muted);
    padding: 6px 11px; border-radius: 999px; font-size: 12px; font-weight: 600;
    cursor: pointer; transition: 0.16s ease; white-space: nowrap; font-family: inherit;
  }
  .pill:hover { background: var(--primary-soft); color: var(--ink); }
  .pill.active { background: var(--primary); color: #fff; }

  .top-actions { display: flex; align-items: center; gap: 6px; white-space: nowrap; }
  .icon-btn {
    border: 1px solid var(--outline-strong); background: var(--surface); color: var(--ink);
    padding: 6px 11px; border-radius: 999px; font-size: 12px; font-weight: 600; cursor: pointer;
    transition: 0.15s; text-decoration: none; display: inline-flex; align-items: center; gap: 5px; font-family: inherit;
  }
  .icon-btn:hover { border-color: var(--primary); color: var(--primary-text); background: var(--primary-soft); }
  .icon-btn.primary { background: var(--ink); color: #fff; border-color: var(--ink); }
  .icon-btn.primary:hover { background: var(--primary); border-color: var(--primary); color: #fff; }

  /* Deck viewport */
  .progress { position: fixed; top: 60px; left: 0; height: 3px; background: var(--primary); z-index: 45; transition: width 0.3s ease; }
  main.deck { position: fixed; inset: 60px 0 54px 0; overflow: hidden; }
  .slide {
    position: absolute; inset: 0; padding: 24px 36px 20px;
    overflow-y: auto; opacity: 0; pointer-events: none;
    transform: translateY(14px); transition: opacity 0.28s ease, transform 0.28s ease;
    display: flex; flex-direction: column;
  }
  .slide.active { opacity: 1; pointer-events: auto; transform: translateY(0); }
  .slide.dark { background: #1e1b18; color: #faf6f1; }
  .slide.dark .card { background: #292521; border-color: #3f3832; color: #faf6f1; }
  .slide.dark .muted { color: #b9aea2; }
  .slide-inner { max-width: 1280px; width: 100%; margin: 0 auto; flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 18px; }

  /* Bottom bar */
  .bottombar {
    position: fixed; bottom: 0; left: 0; right: 0; height: 54px; z-index: 40;
    background: rgba(250, 246, 241, 0.94); border-top: 1px solid var(--outline);
    display: flex; align-items: center; justify-content: space-between; padding: 0 22px; font-size: 12px; color: var(--muted);
  }
  .controls { display: flex; align-items: center; gap: 8px; }
  .ctrl-btn {
    border: 1px solid var(--outline-strong); background: var(--surface); color: var(--ink);
    padding: 6px 14px; border-radius: 999px; font-size: 12px; font-weight: 700; cursor: pointer; font-family: inherit;
  }
  .ctrl-btn:hover:not(:disabled) { background: var(--primary); color: #fff; border-color: var(--primary); }
  .ctrl-btn:disabled { opacity: 0.4; cursor: not-allowed; }

  /* Typography & common cards */
  .kicker {
    display: inline-flex; align-items: center; gap: 8px;
    font-size: 11px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase;
    color: var(--primary-text); background: var(--primary-soft); border: 1px solid #f2d5b8;
    padding: 5px 12px; border-radius: 999px; width: fit-content;
  }
  .slide.dark .kicker { background: rgba(234,123,36,0.18); border-color: rgba(234,123,36,0.45); color: #ffba7a; }
  h1 { font-size: clamp(32px, 4.2vw, 52px); line-height: 1.07; font-weight: 800; letter-spacing: -0.025em; }
  h2 { font-size: clamp(24px, 2.7vw, 34px); line-height: 1.15; font-weight: 800; letter-spacing: -0.02em; }
  h3 { font-size: 16px; font-weight: 700; }
  p.lead { font-size: 16px; line-height: 1.55; color: var(--muted); max-width: 68ch; }
  .muted { color: var(--muted); }
  .accent { color: var(--primary); }
  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; align-items: start; }
  .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
  .grid-hero { display: grid; grid-template-columns: 1.08fr 1fr; gap: 36px; align-items: center; }
  .card {
    background: var(--surface); border: 1px solid var(--outline-strong);
    border-radius: var(--radius); padding: 18px 20px; box-shadow: var(--shadow-sm);
  }
  .btn {
    border: none; border-radius: 999px; padding: 10px 18px; font-size: 13px; font-weight: 700;
    cursor: pointer; transition: 0.16s ease; font-family: inherit;
    display: inline-flex; align-items: center; gap: 7px; text-decoration: none;
  }
  .btn-primary { background: var(--primary); color: #fff; box-shadow: 0 6px 16px rgba(234,123,36,0.28); }
  .btn-primary:hover { background: var(--primary-hover); transform: translateY(-1px); }
  .btn-dark { background: var(--ink); color: #fff; }
  .btn-dark:hover { background: #37312b; transform: translateY(-1px); }
  .btn-ghost { background: var(--surface); color: var(--ink); border: 1px solid var(--outline-strong); }
  .btn-ghost:hover { border-color: var(--primary); background: var(--primary-soft); }
  .btn-sage { background: var(--sage); color: #fff; }
  .btn-red { background: var(--error); color: #fff; }
  .btn-sm { padding: 7px 13px; font-size: 12px; }

  /* Hero */
  .hero-img { width: 100%; border-radius: 22px; box-shadow: var(--shadow); border: 3px solid #fff; display: block; }
  .stat-strip { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 8px; }
  .stat { background: var(--surface); border: 1px solid var(--outline); border-radius: 14px; padding: 12px 14px; }
  .stat b { display: block; font-size: 22px; font-weight: 800; color: var(--ink); }
  .stat span { font-size: 11px; color: var(--muted); font-weight: 600; }

  /* Flip/Problem cards */
  .prob-card {
    background: var(--surface); border: 1.5px solid var(--outline-strong); border-radius: 18px;
    padding: 20px; cursor: pointer; transition: 0.2s; position: relative; min-height: 215px;
    display: flex; flex-direction: column; justify-content: space-between;
  }
  .prob-card:hover { transform: translateY(-3px); border-color: var(--primary); box-shadow: var(--shadow); }
  .prob-card.solved { background: var(--sage-bg); border-color: var(--sage); }
  .prob-badge {
    font-size: 11px; font-weight: 800; padding: 4px 10px; border-radius: 999px; width: fit-content;
    background: var(--error-bg); color: var(--error); border: 1px solid var(--error-border);
  }
  .prob-card.solved .prob-badge { background: #fff; color: var(--sage-text); border-color: #9fd3b0; }
  .prob-big { font-size: 20px; font-weight: 800; margin: 12px 0 8px; line-height: 1.25; }
  .prob-hint { font-size: 11px; font-weight: 700; color: var(--primary-text); }
  .prob-card.solved .prob-hint { color: var(--sage-text); }

  /* Delhi NCR Interactive SVG Map */
  .map-wrap { background: #f8f3ec; border: 1px solid var(--outline-strong); border-radius: 20px; overflow: hidden; box-shadow: var(--shadow-sm); }
  .map-node { cursor: pointer; transition: transform 0.16s ease; }
  .map-node:hover { filter: drop-shadow(0 4px 8px rgba(30,27,24,0.22)); }
  .stock-bar { height: 10px; border-radius: 999px; background: var(--outline); overflow: hidden; display: flex; margin-top: 5px; }
  .stock-bar > div { height: 100%; transition: width 0.35s ease; }

  /* Race Simulator */
  .racer-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; }
  .racer {
    background: #292521; border: 1.5px solid #443c35; border-radius: 14px; padding: 10px;
    transition: all 0.25s ease; font-size: 11px;
  }
  .racer .name { font-weight: 800; font-size: 12px; margin-bottom: 3px; }
  .racer .state { font-family: 'Consolas', monospace; font-size: 10px; color: #b9aea2; }
  .racer.pending { border-color: var(--secondary); background: #37301e; }
  .racer.winner { border-color: var(--sage); background: #193823; box-shadow: 0 0 0 2px rgba(59,158,92,0.35); }
  .racer.winner .state { color: #8ee0a9; font-weight: 700; }
  .racer.loser { border-color: #d97343; background: #36221b; }
  .racer.loser .state { color: #ffba8e; }
  .racer.retry { border-color: var(--secondary); background: #3b3019; }
  .racer.retry .state { color: #ffe07d; }
  .racer.throttle { border-color: #8b8279; background: #2d2926; }
  .racer.throttle .state { color: #d6cdc4; }
  .tx-band { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; margin-top: 10px; }
  .tx-slot {
    background: #24201c; border: 1.5px solid #463e37; border-radius: 12px; padding: 10px 11px;
    transition: 0.25s; font-size: 11px;
  }
  .tx-slot.lit-ok { border-color: var(--sage); background: #183421; }
  .tx-slot.lit-fail { border-color: #ea7b24; background: #3c2214; }
  .tx-slot .idx { font-family: 'Consolas', monospace; font-size: 10px; color: #ffba7a; font-weight: 700; }
  .tx-slot .tbl { font-weight: 800; font-size: 12px; margin: 2px 0; }
  .tx-slot .cond { font-family: 'Consolas', monospace; font-size: 9.5px; color: #bdb2a7; word-break: break-word; }

  /* Invariant Tank */
  .tank-wrap { display: flex; height: 68px; border-radius: 16px; overflow: hidden; border: 2px solid var(--outline-strong); background: var(--outline); }
  .tank-seg {
    height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center;
    color: #fff; font-weight: 800; font-size: 13px; transition: width 0.35s ease; overflow: hidden; white-space: nowrap;
  }
  .eq-box {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 10px;
    background: var(--ink); color: #fff; border-radius: 16px; padding: 14px 18px; font-weight: 700;
  }
  .eq-chip { padding: 5px 12px; border-radius: 10px; font-size: 13px; }
  .ledger-log { max-height: 168px; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; padding-right: 4px; }
  .ledger-row {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    font-size: 12px; padding: 7px 11px; border-radius: 10px; background: var(--bg); border: 1px solid var(--outline);
  }

  /* Phone mockup for Amendment Card */
  .phone-ui {
    width: 340px; max-width: 100%; margin: 0 auto;
    background: #1f1c19; border-radius: 34px; padding: 12px; box-shadow: var(--shadow);
  }
  .phone-screen { background: var(--bg); border-radius: 24px; padding: 16px; color: var(--ink); min-height: 390px; }
  .amend-card { background: #fff; border: 1.5px solid #f5cfa8; border-radius: 16px; padding: 14px; }
  .diff-line { display: flex; justify-content: space-between; font-size: 13px; padding: 5px 0; border-bottom: 1px dashed var(--outline); }
  .diff-line:last-child { border-bottom: none; }

  /* Screenshot Explorer */
  .shot-stage {
    position: relative; background: #efe8df; border: 1px solid var(--outline-strong);
    border-radius: 18px; padding: 14px; display: flex; align-items: center; justify-content: center;
    min-height: 410px; max-height: 465px; overflow: hidden;
  }
  .shot-img-wrap { position: relative; display: inline-block; max-width: 100%; max-height: 430px; }
  .shot-img-wrap img { display: block; max-width: 100%; max-height: 430px; border-radius: 12px; box-shadow: var(--shadow-sm); }
  .hotspot {
    position: absolute; width: 28px; height: 28px; border-radius: 50%;
    background: var(--primary); color: #fff; border: 3px solid #fff;
    font-size: 12px; font-weight: 800; cursor: pointer; transform: translate(-50%, -50%);
    box-shadow: 0 4px 12px rgba(234,123,36,0.55); transition: 0.16s;
  }
  .hotspot:hover, .hotspot.active { transform: translate(-50%, -50%) scale(1.22); background: var(--ink); }

  /* AWS Arch nodes */
  .arch-node {
    background: var(--surface); border: 1.5px solid var(--outline-strong); border-radius: 14px;
    padding: 12px 14px; cursor: pointer; transition: 0.16s; text-align: left; font-family: inherit;
  }
  .arch-node:hover, .arch-node.active { border-color: var(--primary); background: var(--primary-soft); transform: translateY(-2px); }
  .key-row {
    display: grid; grid-template-columns: 115px 1fr 1fr; gap: 8px; padding: 7px 10px;
    border-radius: 10px; cursor: pointer; font-size: 11.5px; border: 1px solid transparent; transition: 0.14s;
  }
  .key-row:hover, .key-row.active { background: var(--primary-soft); border-color: #f0cfa9; }

  /* Notes Drawer & Overview Modal */
  .drawer {
    position: fixed; bottom: 0; left: 22px; right: 22px; max-width: 820px; margin: 0 auto; z-index: 60;
    background: #1e1b18; color: #faf6f1; border-radius: 18px 18px 0 0; padding: 18px 22px;
    box-shadow: 0 -10px 30px rgba(0,0,0,0.28); transform: translateY(105%); visibility: hidden;
    transition: transform 0.25s ease, bottom 0.25s ease, visibility 0.25s;
    font-size: 13.5px; line-height: 1.55;
  }
  .drawer.open { bottom: 54px; transform: translateY(0); visibility: visible; }
  .overview {
    position: fixed; inset: 0; z-index: 80; background: rgba(30,27,24,0.88); backdrop-filter: blur(8px);
    display: none; align-items: center; justify-content: center; padding: 30px;
  }
  .overview.open { display: flex; }
  .overview-grid { max-width: 1120px; width: 100%; display: grid; grid-template-columns: repeat(5, 1fr); gap: 14px; }
  .ov-tile {
    background: var(--bg); color: var(--ink); border-radius: 14px; padding: 14px; cursor: pointer;
    border: 2px solid transparent; transition: 0.16s;
  }
  .ov-tile:hover, .ov-tile.current { border-color: var(--primary); transform: translateY(-2px); }

  .toast {
    position: fixed; top: 72px; right: 22px; z-index: 90; background: var(--ink); color: #fff;
    padding: 9px 16px; border-radius: 999px; font-size: 12px; font-weight: 700;
    opacity: 0; pointer-events: none; transition: 0.2s;
  }
  .toast.show { opacity: 1; }

  @media (max-width: 960px) {
    .grid-hero, .grid-2, .grid-3 { grid-template-columns: 1fr; }
    .racer-grid, .tx-band { grid-template-columns: repeat(2, 1fr); }
    .stat-strip { grid-template-columns: repeat(2, 1fr); }
    .overview-grid { grid-template-columns: repeat(2, 1fr); }
    .slide { padding: 18px 16px; }
  }
</style>
</head>
<body>

<header class="topbar">
  <div class="brand">
    <img src="presentation_assets/generated/shield_logo.png" class="brand-logo" alt="Blanket Run" />
    <span>Blanket Run</span>
    <span class="live-pill"><span class="live-dot"></span>INTERACTIVE LAB</span>
  </div>
  <nav class="nav-pills" id="navPills"></nav>
  <div class="top-actions">
    <button class="icon-btn" onclick="toggleOverview()" title="Slide grid (O)">Grid</button>
    <button class="icon-btn" onclick="toggleNotes()" title="Speaker notes (N)">Notes</button>
    <a class="icon-btn primary" href="https://main.d2c6lmokmarfkc.amplifyapp.com" target="_blank" rel="noopener">Live Site ↗</a>
  </div>
</header>
<div class="progress" id="progress"></div>

<main class="deck" id="deck">

  <!-- SLIDE 1: TITLE -->
  <section class="slide active" data-title="Intro" data-notes="Welcome judges and audience! Keep this deck open beside https://main.d2c6lmokmarfkc.amplifyapp.com. Every widget in this deck is live and clickable — use it to show the concurrency mechanics visually, then switch straight to the deployed site for the real two-browser race.">
    <div class="slide-inner">
      <div class="grid-hero">
        <div style="display:flex;flex-direction:column;gap:16px;">
          <span class="kicker">Winter Hacks 2026 · AWS Builder Center</span>
          <h1>Winter relief logistics that <span class="accent">stays accurate</span> when ten people act at once.</h1>
          <p class="lead">Delhi NCR collection hubs hold donated blankets and jackets. Shelters post what they are short of. Volunteers drive between them. One shared picture of the city — built around an atomic DynamoDB transaction that refuses to double-claim stock or lose goods mid-route.</p>
          <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:4px;">
            <button class="btn btn-primary" onclick="goTo(1)">Start Story →</button>
            <button class="btn btn-dark" onclick="goTo(3)">Jump to Live Race Lab</button>
            <a class="btn btn-ghost" href="https://main.d2c6lmokmarfkc.amplifyapp.com" target="_blank" rel="noopener">Open Live Website ↗</a>
          </div>
          <div class="stat-strip">
            <div class="stat"><b>4</b><span>Delhi NCR Hubs</span></div>
            <div class="stat"><b>6</b><span>Night Shelters</span></div>
            <div class="stat"><b>1</b><span>DynamoDB Table</span></div>
            <div class="stat"><b>$0</b><span>AWS Always-Free</span></div>
          </div>
          <div style="font-size:12px;color:var(--muted);">Team: <b>Shikhar · Kinjal · Parth · Aaryaa</b> · Clickable labs inside: Map · 10-Way Race · Stock Invariant · Amendment Guard · Split Slider · Screenshot Explorer</div>
        </div>
        <div>
          <img src="presentation_assets/generated/hero_card.png" class="hero-img" alt="Volunteer carrying blankets in front of relief van" />
        </div>
      </div>
    </div>
  </section>

  <!-- SLIDE 2: PROBLEM STATEMENT -->
  <section class="slide" data-title="Problem" data-notes="Start with the brief's exact hard requirement: keeping stock accurate when two volunteers claim the same bundle, or a shelter's needs change mid-route. Click each card to reveal how Blanket Run turns each WhatsApp failure into a guaranteed system invariant.">
    <div class="slide-inner">
      <span class="kicker">The Problem Statement</span>
      <h2>WhatsApp groups &amp; shared spreadsheets fail <span class="accent">in three costly ways</span> at 9 PM.</h2>
      <p class="lead">The brief isn't asking for CRUD with a nice UI. Its hard requirement is <strong>keeping stock accurate when two volunteers claim the same bundle, or a shelter's needs change mid-route.</strong> Click each card below to reveal our engineering answer.</p>
      <div class="grid-3">
        <div class="prob-card" onclick="toggleProb(this)">
          <div>
            <span class="prob-badge" data-before="FAILURE 01 · DOUBLE CLAIM" data-after="SOLVED · ATOMIC TX">FAILURE 01 · DOUBLE CLAIM</span>
            <div class="prob-big" data-before="Two volunteers drive to the same hub for the same bundle." data-after="One TransactWriteItems: 1 winner, 9 typed recovery cards.">Two volunteers drive to the same hub for the same bundle.</div>
            <p class="muted" style="font-size:13.5px;line-height:1.5;" data-before="Cost: A wasted trip, fuel burned, an angry volunteer, and a shelter still waiting in the cold." data-after="Positional CancellationReasons maps index [0] → ALREADY_CLAIMED, names who won &amp; offers 3 nearby alternatives in 1 tap.">Cost: A wasted trip, fuel burned, an angry volunteer, and a shelter still waiting in the cold.</p>
          </div>
          <div class="prob-hint" data-before="Click to reveal how we solved it →" data-after="✓ Solved — click to view failure">Click to reveal how we solved it →</div>
        </div>
        <div class="prob-card" onclick="toggleProb(this)">
          <div>
            <span class="prob-badge" data-before="FAILURE 02 · STALE ROUTE" data-after="SOLVED · VERSIONED DIFF">FAILURE 02 · STALE ROUTE</span>
            <div class="prob-big" data-before="A shelter's need changes while a van is already on the road." data-after="Monotonic request version + live Amendment Card on the run sheet.">A shelter's need changes while a van is already on the road.</div>
            <p class="muted" style="font-size:13.5px;line-height:1.5;" data-before="Cost: Wrong goods delivered at the gate, awkward phone calls, and blankets driven all the way back." data-after="Server computes exact item-by-item diff (+6 jacket child, 0 → 6), pushes via AppSync, and refuses cuts below in-transit qty.">Cost: Wrong goods delivered at the gate, awkward phone calls, and blankets driven all the way back.</p>
          </div>
          <div class="prob-hint" data-before="Click to reveal how we solved it →" data-after="✓ Solved — click to view failure">Click to reveal how we solved it →</div>
        </div>
        <div class="prob-card" onclick="toggleProb(this)">
          <div>
            <span class="prob-badge" data-before="FAILURE 03 · LYING STOCK" data-after="SOLVED · CONSERVATION LAW">FAILURE 03 · LYING STOCK</span>
            <div class="prob-big" data-before="Nobody trusts the sheet — 310 blankets, only 4 jackets left." data-after="Delta-only stock counters + append-only ledger invariant.">Nobody trusts the sheet — 310 blankets, only 4 jackets left.</div>
            <p class="muted" style="font-size:13.5px;line-height:1.5;" data-before="Cost: Donors keep sending adult blankets while infant blankets and jackets hit zero across the city." data-after="WORN items route to recycling; Stock Board flags shortages against open needs; every movement obeys Σ(states) == Σ(INTAKE).">Cost: Donors keep sending adult blankets while infant blankets and jackets hit zero across the city.</p>
          </div>
          <div class="prob-hint" data-before="Click to reveal how we solved it →" data-after="✓ Solved — click to view failure">Click to reveal how we solved it →</div>
        </div>
      </div>
      <div class="card" style="background:var(--ink);color:#faf6f1;border:none;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
        <div>
          <div style="font-size:11px;font-weight:800;letter-spacing:0.08em;color:var(--secondary);">OUR DESIGN THESIS</div>
          <div style="font-size:18px;font-weight:700;margin-top:2px;">Treat <span style="color:#ffba7a;">correctness under contention</span> as the product — every screen makes that transaction legible.</div>
        </div>
        <button class="btn btn-primary btn-sm" onclick="goTo(2)">Explore Delhi NCR Map →</button>
      </div>
    </div>
  </section>

  <!-- SLIDE 3: INTERACTIVE DELHI NCR MAP -->
  <section class="slide" data-title="NCR Map" data-notes="These are REAL lat/lng coordinates from packages/fixtures/src/hubs.ts and shelters.ts. Click Dwarka Sec 12 to show the real lopsided donation imbalance (310 adult blankets vs 4 jackets). Click Yamuna Pushta or Nizamuddin to show live requests and distances.">
    <div class="slide-inner">
      <div style="display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:12px;">
        <div>
          <span class="kicker">Interactive Visual · Real Coordinates</span>
          <h2>One live picture across Delhi NCR</h2>
        </div>
        <span class="muted" style="font-size:13px;">Click any <strong>Hub (H)</strong> or <strong>Shelter</strong> pin to inspect stock, shortages &amp; haversine distance</span>
      </div>
      <div class="grid-2" style="grid-template-columns: 1.45fr 1fr; align-items: stretch;">
        <div class="map-wrap">
          <svg id="ncrSvg" viewBox="0 0 760 470" style="width:100%;height:100%;display:block;"></svg>
        </div>
        <div class="card" id="mapInspector" style="display:flex;flex-direction:column;justify-content:space-between;gap:14px;">
        </div>
      </div>
    </div>
  </section>

  <!-- SLIDE 4: INTERACTIVE 10-VOLUNTEER RACE SIMULATOR -->
  <section class="slide dark" data-title="Race Lab" data-notes="This visualizes amplify/functions/claim-bundle/transaction.ts! Fire 10 simultaneous claims to watch the exact positional CancellationReasons mapping. Notice ~1/3 return TransactionConflict (retry!) instead of ConditionalCheckFailed — and toggle 25 WCU Throttle to show why throttles are NEVER falsely blamed on another volunteer.">
    <div class="slide-inner">
      <div style="display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:12px;">
        <div>
          <span class="kicker">Hard Part #1 · Interactive Contention Simulator</span>
          <h2>10 Volunteers · 1 Bundle · Atomic <span class="mono" style="color:#ffba7a;">TransactWriteItems</span></h2>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
          <label style="font-size:12px;color:#d6cdc4;display:inline-flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="throttleToggle" /> Simulate 25 WCU Burst Throttle
          </label>
          <button class="btn btn-primary btn-sm" onclick="fireRace()">⚡ Fire 10 Simultaneous Claims</button>
          <button class="btn btn-ghost btn-sm" style="background:#2f2a25;color:#fff;border-color:#534a41;" onclick="replayWinner()">↻ Replay Winner Key</button>
          <button class="btn btn-ghost btn-sm" style="background:transparent;color:#d6cdc4;border-color:#463e37;" onclick="resetRace()">Reset</button>
        </div>
      </div>

      <div class="card" style="padding:14px 16px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <span style="font-size:12px;font-weight:700;color:#ffba7a;">SINGLE DYNAMODB TRANSACTION — POSITIONAL INDEX = ERROR CODE</span>
          <span id="raceSummary" class="mono" style="font-size:12px;color:#b9aea2;">Bundle B-CONTEST-1 · status=AVAILABLE · version=0</span>
        </div>
        <div class="tx-band" id="txBand">
          <div class="tx-slot" id="slot0"><div class="idx">[0] BUNDLE</div><div class="tbl">ALREADY_CLAIMED</div><div class="cond">status = AVAILABLE AND version = :v</div></div>
          <div class="tx-slot" id="slot1"><div class="idx">[1] REQUEST</div><div class="tbl">REQUEST_CHANGED</div><div class="cond">version = :rv AND committed &lt;= :max</div></div>
          <div class="tx-slot" id="slot2"><div class="idx">[2..N+1] STOCK</div><div class="tbl">INSUFFICIENT_STOCK</div><div class="cond">allocated &gt;= :lineQty (per SKU!)</div></div>
          <div class="tx-slot" id="slot3"><div class="idx">[N+2] RUN</div><div class="tbl">RUN_ALREADY_EXISTS</div><div class="cond">attribute_not_exists(PK) (SHA-256 id)</div></div>
          <div class="tx-slot" id="slot4"><div class="idx">[N+3] LEDGER</div><div class="tbl">APPEND-ONLY</div><div class="cond">unconditional Put (audit event)</div></div>
        </div>
      </div>

      <div class="racer-grid" id="racerGrid"></div>

      <div id="raceResultBar" style="display:grid;grid-template-columns:1.25fr 1fr;gap:14px;">
        <div class="card" style="padding:14px 16px;font-size:12.5px;line-height:1.5;">
          <b style="color:#8ee0a9;">Why this matters (2 subtle bugs we caught):</b><br/>
          1. <b>Multi-SKU debit (19 Dec fix):</b> earlier builds deducted all units from <code>items[0]</code>. Now item band <code>[2..N+1]</code> updates <b>one SKU per line</b>.<br/>
          2. <b>TransactionConflict ≠ lost race:</b> ~⅓ of 10-way losers hit in-flight conflict with no failed index → retried, never mislabeled. Throttles print separately.
        </div>
        <div class="card" id="loserPreview" style="padding:14px 16px;background:#fff;color:var(--ink);border-color:#f5cfa8;">
          <div style="font-size:11px;font-weight:800;color:var(--primary-text);">LIVE LOSER RECOVERY PREVIEW</div>
          <div style="font-size:13px;color:var(--muted);margin-top:4px;">Press <strong>Fire 10 Simultaneous Claims</strong> above to see the exact card losing volunteers receive instead of "something went wrong".</div>
        </div>
      </div>
    </div>
  </section>

  <!-- SLIDE 5: INTERACTIVE STOCK INVARIANT SANDBOX -->
  <section class="slide" data-title="Invariant" data-notes="Click through a complete lifecycle: good intake, WORN intake (notice it goes to recycle, never dispatchable!), bundle creation, split bundle (notice NO stock moves!), claim, start run, and short delivery (variance returns to available). Every single step preserves the conservation equation!">
    <div class="slide-inner">
      <div>
        <span class="kicker">Interactive Conservation Law · Per SKU, Per Hub</span>
        <h2>Every blanket is accounted for — <span class="accent">never overwritten</span>, only moved by deltas.</h2>
      </div>
      <div class="eq-box" id="eqBox"></div>
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px;">
          <span style="font-size:13px;font-weight:800;">BLANKET (ADULT) · Dwarka Sector 12 Hub</span>
          <span id="invStatus" class="live-pill"><span class="live-dot"></span>INVARIANT HOLDS</span>
        </div>
        <div class="tank-wrap" id="tankWrap"></div>
        <div style="display:flex;flex-wrap:wrap;gap:14px;margin-top:10px;font-size:12px;color:var(--muted);">
          <span><b style="color:#3b9e5c;">●</b> Available (loose on floor)</span>
          <span><b style="color:#f5b41e;">●</b> Allocated (in unclaimed bundle)</span>
          <span><b style="color:#ea7b24;">●</b> Committed (claimed / in van)</span>
          <span><b style="color:#1e5b8c;">●</b> Delivered (handed over)</span>
          <span><b style="color:#8b8279;">●</b> Recycled (WORN — excluded!)</span>
        </div>
      </div>
      <div class="grid-2" style="grid-template-columns:1.1fr 1fr;">
        <div class="card" style="display:flex;flex-wrap:wrap;gap:8px;align-content:flex-start;">
          <div style="width:100%;font-size:12px;font-weight:800;color:var(--muted);margin-bottom:2px;">TRIGGER REAL MUTATIONS</div>
          <button class="btn btn-sage btn-sm" onclick="invAct('intake')">+40 Good Intake</button>
          <button class="btn btn-ghost btn-sm" onclick="invAct('worn')">+15 WORN Intake (Recycle)</button>
          <button class="btn btn-primary btn-sm" onclick="invAct('bundle')">Bundle 20 (avail → alloc)</button>
          <button class="btn btn-dark btn-sm" onclick="invAct('split')">Split "Take 12" (0 stock moved!)</button>
          <button class="btn btn-primary btn-sm" onclick="invAct('claim')">Claim 20 (alloc → commit)</button>
          <button class="btn btn-sage btn-sm" onclick="invAct('deliverFull')">Deliver 20/20</button>
          <button class="btn btn-red btn-sm" onclick="invAct('deliverShort')">Deliver Short 17/20 (3 variance)</button>
          <button class="btn btn-ghost btn-sm" onclick="invReset()">Reset Tank</button>
        </div>
        <div class="card">
          <div style="font-size:12px;font-weight:800;color:var(--muted);margin-bottom:8px;">APPEND-ONLY LEDGER STREAM</div>
          <div class="ledger-log" id="invLedger"></div>
        </div>
      </div>
    </div>
  </section>

  <!-- SLIDE 6: INTERACTIVE AMENDMENT & GUARDRAIL LAB -->
  <section class="slide" data-title="Amendments" data-notes="Try adding 6 child jackets — see the live server-computed diff appear on the phone Amendment Card. Then try cutting adult blankets below 40 (already in Imran's van!). Watch the server guardrail refuse it outright with the exact in-transit count.">
    <div class="slide-inner">
      <div class="grid-2" style="grid-template-columns:1.1fr 0.95fr;align-items:center;">
        <div style="display:flex;flex-direction:column;gap:14px;">
          <span class="kicker">Hard Part #2 · Interactive Amendment Lab</span>
          <h2>Shelter needs change <span class="accent">mid-route</span> — without silently rerouting drivers.</h2>
          <p class="lead" style="font-size:14.5px;">Imran is already driving <b>40 × blanket (adult)</b> to <b>Yamuna Pushta</b>. Edit the shelter's live request below to see the server-computed diff push to his phone — and test the guardrail by trying to cut below 40.</p>
          <div class="card" style="display:flex;flex-direction:column;gap:12px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <div>
                <div style="font-weight:800;font-size:14px;">REQ-YP-0001 · Yamuna Pushta</div>
                <div class="muted mono" style="font-size:11.5px;">version=<span id="reqVer">0</span> · committedQty=<b>40</b> (in transit)</div>
              </div>
              <span class="live-pill" id="amendModePill" style="background:var(--secondary-soft);color:#694b00;">EDITING LIVE</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-top:1px solid var(--outline);">
              <div><b>blanket (adult)</b> <span class="muted" style="font-size:12px;">· floor: 40 in van</span></div>
              <div style="display:flex;align-items:center;gap:8px;">
                <button class="ctrl-btn" onclick="adjAmend('blanket',-5)">−5</button>
                <b class="mono" id="valBlanket" style="min-width:26px;text-align:center;">40</b>
                <button class="ctrl-btn" onclick="adjAmend('blanket',5)">+5</button>
              </div>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-top:1px solid var(--outline);">
              <div><b>jacket (child)</b> <span class="muted" style="font-size:12px;">· newly requested</span></div>
              <div style="display:flex;align-items:center;gap:8px;">
                <button class="ctrl-btn" onclick="adjAmend('jacket',-3)">−3</button>
                <b class="mono" id="valJacket" style="min-width:26px;text-align:center;">0</b>
                <button class="ctrl-btn" onclick="adjAmend('jacket',3)">+3</button>
              </div>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;padding-top:4px;">
              <button class="btn btn-primary btn-sm" onclick="submitAmend()">Push Amendment (bump version)</button>
              <button class="btn btn-red btn-sm" onclick="tryCutBelow()">Try Cut to 25 (Test Guardrail)</button>
              <button class="btn btn-ghost btn-sm" onclick="resetAmend()">Reset</button>
            </div>
            <div id="amendError" style="display:none;background:var(--error-bg);border:1px solid var(--error-border);color:var(--error);padding:10px 12px;border-radius:12px;font-size:12.5px;font-weight:600;"></div>
          </div>
        </div>
        <div>
          <div class="phone-ui">
            <div class="phone-screen" id="amendPhone"></div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- SLIDE 7: INTERACTIVE SPLIT BUNDLE ("TAKE N") & CUSTODY -->
  <section class="slide" data-title="Split & Run" data-notes="Drag the slider to show how splitBundle handles any mismatch between bundle size and remaining shelter need — and notice NO stock rows move! Below is the 3-state custody flow keeping Claimed distinct from Collected.">
    <div class="slide-inner">
      <div>
        <span class="kicker">Smart Dispatch · Zero-Stock-Move Split</span>
        <h2>Bundle bigger than the need? <span class="accent">Carve off "Take N"</span> — zero stock rows touched.</h2>
      </div>
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:14px;">
          <div>
            <b style="font-size:15px;">Shelter Remaining Need vs Bundle <span class="mono">B-2M9</span> (65 units: 40 blankets + 25 jackets)</b>
            <div class="muted" style="font-size:12.5px;">Drag slider to simulate how much the shelter still needs</div>
          </div>
          <div style="display:flex;align-items:center;gap:12px;">
            <input type="range" id="splitSlider" min="5" max="65" value="40" step="5" oninput="renderSplit()" style="width:200px;accent-color:var(--primary);" />
            <span class="mono" style="font-size:20px;font-weight:800;color:var(--primary);" id="splitNeedLabel">40</span>
          </div>
        </div>
        <div class="grid-3" id="splitVisual" style="align-items:stretch;"></div>
      </div>
      <div class="card" style="background:var(--bg);">
        <div style="font-size:12px;font-weight:800;color:var(--primary-text);margin-bottom:10px;">"CLAIMED" IS NOT "COLLECTED" — STATUS LIVES IN THE DYNAMODB SORT KEY</div>
        <div style="display:grid;grid-template-columns:1fr auto 1fr auto 1fr;gap:10px;align-items:center;">
          <div class="card" style="padding:12px 14px;border-color:var(--secondary);background:var(--secondary-soft);">
            <div style="font-weight:800;font-size:13.5px;">1. CLAIMED</div>
            <div class="mono" style="font-size:10.5px;color:#694b00;">RUN#CLAIMED#&lt;id&gt;</div>
            <div style="font-size:11.5px;color:var(--muted);margin-top:4px;">Spoken for, still on hub floor. Delivery form hidden!</div>
          </div>
          <div style="font-weight:800;color:var(--primary);font-size:18px;">→</div>
          <div class="card" style="padding:12px 14px;border-color:var(--primary);background:var(--primary-soft);">
            <div style="font-weight:800;font-size:13.5px;">2. IN_PROGRESS</div>
            <div class="mono" style="font-size:10.5px;color:var(--primary-text);">RUN#IN_PROGRESS#&lt;id&gt;</div>
            <div style="font-size:11.5px;color:var(--muted);margin-top:4px;">Driver tapped "I have collected it". Van is on the road.</div>
          </div>
          <div style="font-weight:800;color:var(--sage);font-size:18px;">→</div>
          <div class="card" style="padding:12px 14px;border-color:var(--sage);background:var(--sage-bg);">
            <div style="font-weight:800;font-size:13.5px;">3. DELIVERED / VARIANCE</div>
            <div class="mono" style="font-size:10.5px;color:var(--sage-text);">RUN#DELIVERED#&lt;id&gt;</div>
            <div style="font-size:11.5px;color:var(--muted);margin-top:4px;">Actual handover qty recorded; shortfall returns to hub.</div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- SLIDE 8: INTERACTIVE SCREENSHOT HOTSPOT EXPLORER -->
  <section class="slide" data-title="Screens" data-notes="Actual screenshots captured from Blanket Run! Switch tabs across consoles and click glowing orange numbered pins to explain the backend mechanics behind each UI element.">
    <div class="slide-inner">
      <div style="display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:10px;">
        <div>
          <span class="kicker">Actual Website Screenshots · Interactive Tour</span>
          <h2>Click the numbered pins to inspect what powers each screen</h2>
        </div>
        <div id="shotTabs" style="display:flex;flex-wrap:wrap;gap:6px;"></div>
      </div>
      <div class="grid-2" style="grid-template-columns:1.35fr 0.85fr;align-items:stretch;">
        <div class="shot-stage">
          <div class="shot-img-wrap" id="shotWrap">
            <img id="shotImg" src="" alt="Blanket Run screenshot" />
          </div>
        </div>
        <div class="card" id="shotExplain" style="display:flex;flex-direction:column;justify-content:space-between;gap:12px;"></div>
      </div>
    </div>
  </section>

  <!-- SLIDE 9: AWS $0 ARCHITECTURE & SINGLE TABLE -->
  <section class="slide" data-title="AWS $0" data-notes="Click any AWS service card or DynamoDB key pattern to inspect how Blanket Run stays inside the exact 25/25 always-free DynamoDB allowance while doing zero table Scans.">
    <div class="slide-inner">
      <div>
        <span class="kicker">Built on AWS · Always-Free Architecture</span>
        <h2>Every service earns its place — <span class="accent">15/15 base + 10/10 GSI1 = 25/25 WCU/RCU ($0)</span></h2>
      </div>
      <div class="grid-2" style="grid-template-columns:1.15fr 1fr;align-items:stretch;">
        <div class="card" style="display:flex;flex-direction:column;gap:12px;">
          <div style="font-size:12px;font-weight:800;color:var(--muted);">CLICK ANY AWS COMPONENT</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;" id="awsGrid"></div>
          <div id="awsDetail" style="background:var(--bg);border:1px solid var(--outline);border-radius:12px;padding:12px 14px;font-size:13px;line-height:1.5;"></div>
        </div>
        <div class="card" style="display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:12px;font-weight:800;color:var(--muted);">SINGLE-TABLE DESIGN (ZERO SCANS)</span>
            <span class="live-pill">BlanketRun</span>
          </div>
          <div style="display:grid;grid-template-columns:115px 1fr 1fr;gap:8px;font-size:10px;font-weight:800;color:var(--muted);padding:0 10px;">
            <span>ENTITY</span><span>PK</span><span>SK</span>
          </div>
          <div id="keyRows" style="display:flex;flex-direction:column;gap:3px;"></div>
          <div id="keyNote" style="margin-top:auto;background:var(--ink);color:#faf6f1;padding:11px 13px;border-radius:12px;font-size:12px;line-height:1.45;"></div>
        </div>
      </div>
    </div>
  </section>

  <!-- SLIDE 10: PROOF & LIVE DEMO LAUNCHPAD -->
  <section class="slide" data-title="Demo & Proof" data-notes="Verified results on commit b82d11c plus one-click copy test credentials so you can run the live two-browser race right beside this deck!">
    <div class="slide-inner">
      <div>
        <span class="kicker">Verified Numbers · Ready to Demo Live</span>
        <h2>Proof you can run — and <span class="accent">four live accounts</span> to race right now</h2>
      </div>
      <div class="stat-strip" style="grid-template-columns:repeat(6,1fr);">
        <div class="stat"><b>73/73</b><span>Unit tests</span></div>
        <div class="stat"><b>49/49</b><span>Golden path</span></div>
        <div class="stat"><b>60/60</b><span>Edge cases</span></div>
        <div class="stat"><b>1 / 9</b><span>10-way race</span></div>
        <div class="stat"><b>22</b><span>E2E shots</span></div>
        <div class="stat"><b>2 / 2</b><span>Live subs</span></div>
      </div>
      <div class="grid-2" style="grid-template-columns:1.15fr 1fr;align-items:stretch;">
        <div class="card" style="display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <b style="font-size:14px;">Disposable Demo Accounts (click to copy)</b>
            <button class="btn btn-ghost btn-sm" onclick="copyText('E2e-Blanket!462245','Password copied!')">Copy Password</button>
          </div>
          <div style="font-size:12px;color:var(--muted);">Password for all four: <code style="background:var(--primary-soft);padding:2px 7px;border-radius:6px;color:var(--primary-text);font-weight:700;">E2e-Blanket!462245</code></div>
          <div id="demoAccts" style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:4px;"></div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:auto;padding-top:6px;">
            <a class="btn btn-primary" href="https://main.d2c6lmokmarfkc.amplifyapp.com" target="_blank" rel="noopener">Open Live Website ↗</a>
            <a class="btn btn-dark" href="https://github.com/hind-shikhar/blanket_run" target="_blank" rel="noopener">GitHub Repo ↗</a>
          </div>
        </div>
        <div class="card" style="display:flex;flex-direction:column;gap:10px;">
          <b style="font-size:14px;">Honest Limitations (What's Next)</b>
          <ul style="font-size:12.5px;line-height:1.6;padding-left:18px;color:var(--ink);">
            <li><b>Role routing is client-side:</b> Cognito Groups + per-operation auth is step 1 for production.</li>
            <li><b>No cancel/release run yet:</b> releasing a claimed run back to <code>AVAILABLE</code> is next.</li>
            <li><b>Partial requests don't re-open:</b> redirect engine designed, deferred from v1.</li>
            <li><b>Straight-line haversine distance:</b> honest over 6 city shelters without paid Maps API.</li>
            <li><b>25 WCU throttles bursts:</b> explicitly separated from lost races in harness output.</li>
          </ul>
          <div style="font-size:11.5px;color:var(--muted);margin-top:auto;background:var(--bg);padding:9px 11px;border-radius:10px;">
            <b>Live demo tip:</b> Open Volunteer 1 in a normal tab &amp; Volunteer 2 in Incognito at 390px phone width, side-by-side, and click <b>Claim</b> on <code>B-CONTEST-1</code> together!
          </div>
        </div>
      </div>
    </div>
  </section>

</main>

<div class="drawer" id="notesDrawer">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
    <b style="color:#ffba7a;font-size:12px;letter-spacing:0.06em;">PRESENTER SPEAKER NOTES</b>
    <button onclick="toggleNotes()" style="background:none;border:none;color:#d6cdc4;cursor:pointer;font-size:14px;">✕</button>
  </div>
  <div id="notesText"></div>
</div>

<div class="overview" id="overview" onclick="if(event.target===this)toggleOverview()">
  <div style="max-width:1120px;width:100%;">
    <div style="color:#fff;display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
      <b style="font-size:18px;">Slide Overview (click any slide)</b>
      <button class="btn btn-ghost btn-sm" onclick="toggleOverview()">Close (Esc)</button>
    </div>
    <div class="overview-grid" id="overviewGrid"></div>
  </div>
</div>

<div class="toast" id="toast">Copied!</div>

<footer class="bottombar">
  <div id="slideCounter">Slide 1 of 10 · Use ← / → arrows · N for Notes · O for Grid</div>
  <div class="controls">
    <button class="ctrl-btn" id="prevBtn" onclick="goTo(idx-1)">← Prev</button>
    <button class="ctrl-btn" id="nextBtn" onclick="goTo(idx+1)">Next →</button>
  </div>
</footer>

<script>
const slides = [...document.querySelectorAll('.slide')];
let idx = 0;

function renderChrome() {
  slides.forEach((s, i) => s.classList.toggle('active', i === idx));
  document.getElementById('progress').style.width = ((idx + 1) / slides.length * 100) + '%';
  document.getElementById('slideCounter').textContent = `Slide ${idx + 1} of ${slides.length} — ${slides[idx].dataset.title}  ·  Keys: ← / → · N notes · O grid`;
  document.getElementById('prevBtn').disabled = idx === 0;
  document.getElementById('nextBtn').disabled = idx === slides.length - 1;
  document.getElementById('notesText').textContent = slides[idx].dataset.notes || '';
  document.querySelectorAll('#navPills .pill').forEach((p, i) => p.classList.toggle('active', i === idx));
  document.querySelectorAll('#overviewGrid .ov-tile').forEach((t, i) => t.classList.toggle('current', i === idx));
}
function goTo(n) { idx = Math.max(0, Math.min(slides.length - 1, n)); renderChrome(); }
function toggleNotes() { document.getElementById('notesDrawer').classList.toggle('open'); }
function toggleOverview() { document.getElementById('overview').classList.toggle('open'); }
function showToast(msg) {
  const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 1600);
}
function copyText(txt, msg) {
  navigator.clipboard?.writeText(txt).then(() => showToast(msg || 'Copied!')).catch(() => showToast(txt));
}

// Build top pills & overview grid
const navPills = document.getElementById('navPills');
const ovGrid = document.getElementById('overviewGrid');
slides.forEach((s, i) => {
  const b = document.createElement('button');
  b.className = 'pill'; b.textContent = s.dataset.title; b.onclick = () => goTo(i);
  navPills.appendChild(b);
  const t = document.createElement('div');
  t.className = 'ov-tile';
  t.innerHTML = `<div style="font-size:11px;font-weight:800;color:var(--primary-text);">${String(i+1).padStart(2,'0')}</div><div style="font-weight:800;font-size:14px;margin-top:4px;">${s.dataset.title}</div>`;
  t.onclick = () => { goTo(i); toggleOverview(); };
  ovGrid.appendChild(t);
});
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); goTo(idx + 1); }
  else if (e.key === 'ArrowLeft') goTo(idx - 1);
  else if (e.key.toLowerCase() === 'n') toggleNotes();
  else if (e.key.toLowerCase() === 'o') toggleOverview();
  else if (e.key === 'Escape') { document.getElementById('overview').classList.remove('open'); document.getElementById('notesDrawer').classList.remove('open'); }
});

// Slide 2: Interactive problem cards
function toggleProb(el) {
  const solved = el.classList.toggle('solved');
  el.querySelectorAll('[data-before]').forEach(node => {
    node.textContent = solved ? node.dataset.after : node.dataset.before;
  });
}

// Slide 3: Real-coordinate Delhi NCR interactive map
const HUBS = [
  { id: 'H-DWARKA-12', kind: 'hub', name: 'Dwarka Sector 12 Community Centre', short: 'Dwarka Sec 12', addr: 'Sector 12, Dwarka, New Delhi 110078', lat: 28.5921, lng: 77.0460, meta: 'Hours 07:00–21:00 · Cap 1,200', stock: [['Blanket (adult)', 310, 60, 0, '#3b9e5c'], ['Blanket (child)', 64, 0, 0, '#3b9e5c'], ['Blanket (infant)', 6, 0, 0, '#ba1a1a'], ['Jacket (adult)', 4, 0, 0, '#ba1a1a'], ['Warm wear (adult)', 88, 0, 0, '#3b9e5c']], note: 'Severe imbalance: 310 adult blankets on hand vs only 4 adult jackets! Stock board flags donors immediately.' },
  { id: 'H-OKHLA-3', kind: 'hub', name: 'Okhla Phase 3 Relief Depot', short: 'Okhla Ph 3', addr: 'Okhla Industrial Area Phase 3, New Delhi 110020', lat: 28.5355, lng: 77.2730, meta: 'Hours 06:00–22:00 · Cap 2,000', stock: [['Blanket (adult)', 180, 40, 30, '#3b9e5c'], ['Jacket (adult)', 95, 25, 0, '#3b9e5c'], ['Jacket (child)', 48, 0, 0, '#3b9e5c'], ['Sleeping bag (adult)', 36, 0, 0, '#3b9e5c'], ['Warm wear (child)', 108, 0, 12, '#ea7b24']], note: 'Best-stocked depot. Holds B-2M9 (40 blankets + 25 jackets — multi-SKU!) and B-3QP (claimed, not yet collected).' },
  { id: 'H-ROHINI-7', kind: 'hub', name: 'Rohini Sector 7 School Hall', short: 'Rohini Sec 7', addr: 'Sector 7, Rohini, New Delhi 110085', lat: 28.7041, lng: 77.1025, meta: 'Hours 08:00–20:00 · Cap 800', stock: [['Blanket (adult)', 22, 0, 0, '#ea7b24'], ['Jacket (child)', 7, 0, 0, '#ba1a1a'], ['Warm wear (adult)', 40, 0, 0, '#3b9e5c']], note: 'Small north-west hub — nearly out of child jackets.' },
  { id: 'H-NOIDA-62', kind: 'hub', name: 'Noida Sector 62 Gurudwara Langar Hall', short: 'Noida Sec 62', addr: 'Sector 62, Noida, UP 201309', lat: 28.6274, lng: 77.3716, meta: 'Hours 05:30–23:00 · Cap 1,500', stock: [['Sleeping bag (adult)', 39, 55, 0, '#f5b41e'], ['Warm wear (adult)', 210, 0, 0, '#3b9e5c'], ['Warm wear (child)', 95, 0, 0, '#3b9e5c'], ['Blanket (adult)', 18, 0, 0, '#ea7b24'], ['Jacket (infant)', 2, 0, 0, '#ba1a1a']], note: '55 allocated = B-9QF (20) + B-6XJ (35). B-6XJ triggers "Take 20" split against Kapashera\'s 20-bag ask.' }
];
const SHELTERS = [
  { id: 'S-YAMUNA-PUSHTA', kind: 'shelter', status: 'CRITICAL', name: 'Yamuna Pushta Rain Basera', short: 'Yamuna Pushta', addr: 'Yamuna Pushta, near ISBT Kashmere Gate, Delhi 110006', lat: 28.6670, lng: 77.2290, beds: 250, ask: '80 × blanket (adult) · CRITICAL', note: 'Featured in the race loser & "Take 40" live screenshots!' },
  { id: 'S-NIZAMUDDIN', kind: 'shelter', status: 'AMENDED', name: 'Nizamuddin Basti Night Shelter', short: 'Nizamuddin', addr: 'Nizamuddin West, New Delhi 110013', lat: 28.5918, lng: 77.2432, beds: 180, ask: '25 blankets + 15 jackets (AMENDED v1 · 40 in van)', note: 'Imran\'s IN_PROGRESS run is carrying the original 40 blankets while the shelter amended the list.' },
  { id: 'S-SEELAMPUR', kind: 'shelter', status: 'PARTIAL', name: 'Seelampur Community Shelter', short: 'Seelampur', addr: 'Seelampur, North East Delhi 110053', lat: 28.6700, lng: 77.2680, beds: 140, ask: '50 × blanket (adult) · PARTIAL (30 in van)', note: 'amendRequest refuses any cut below committedQty = 30!' },
  { id: 'S-MAYUR-VIHAR', kind: 'shelter', status: 'CRITICAL', name: 'Mayur Vihar Phase 1 Shelter', short: 'Mayur Vihar', addr: 'Mayur Vihar Phase 1, Delhi 110091', lat: 28.6050, lng: 77.2910, beds: 90, ask: '12 infant blankets + 30 child warm wear', note: 'Women & children shelter — tight 4h deadline.' },
  { id: 'S-SARAI-KALE', kind: 'shelter', status: 'HIGH', name: 'Sarai Kale Khan Shelter', short: 'Sarai Kale Khan', addr: 'Sarai Kale Khan, New Delhi 110013', lat: 28.5885, lng: 77.2585, beds: 120, ask: '25 adult jackets + 40 warm wear', note: 'Pairs naturally with Okhla Phase 3 Depot.' },
  { id: 'S-KAPASHERA', kind: 'shelter', status: 'NORMAL', name: 'Kapashera Border Workers Shelter', short: 'Kapashera', addr: 'Kapashera, South West Delhi 110037', lat: 28.5200, lng: 77.0620, beds: 200, ask: '20 × sleeping bag (adult)', note: 'Previous run delivered 17/20 — 3 logged as VARIANCE.' }
];
const ALL_NODES = [...HUBS, ...SHELTERS];
function hav(a, b) {
  const R = 6371, dLat = (b.lat-a.lat)*Math.PI/180, dLng = (b.lng-a.lng)*Math.PI/180;
  const s = Math.sin(dLat/2)**2 + Math.cos(a.lat*Math.PI/180)*Math.cos(b.lat*Math.PI/180)*Math.sin(dLng/2)**2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
function proj(lat, lng) {
  const x = 60 + (lng - 77.00) / (77.42 - 77.00) * 640;
  const y = 50 + (28.74 - lat) / (28.74 - 28.49) * 370;
  return [x, y];
}
let selectedNode = HUBS[0];
function renderMap() {
  const svg = document.getElementById('ncrSvg');
  let out = `<defs><pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M 48 0 L 0 0 0 48" fill="none" stroke="#eae0d4" stroke-width="1"/></pattern></defs>`;
  out += `<rect width="760" height="470" fill="#fbf7f2"/><rect width="760" height="470" fill="url(#grid)"/>`;
  // Outer ring road hint
  out += `<ellipse cx="380" cy="240" rx="185" ry="130" fill="none" stroke="#e4d9cb" stroke-width="4"/>`;
  // Yamuna
  const yam = [[28.745,77.212],[28.705,77.224],[28.668,77.234],[28.63,77.25],[28.59,77.282],[28.54,77.312],[28.49,77.345]].map(([la,lo])=>proj(la,lo).join(',')).join(' ');
  out += `<polyline points="${yam}" fill="none" stroke="#bcdaf0" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>`;
  out += `<polyline points="${yam}" fill="none" stroke="#d9ebf8" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
  out += `<text x="415" y="75" font-size="11" font-weight="700" fill="#4f82a8">Yamuna River</text>`;

  // Lines from selected node to opposite kind
  const peers = selectedNode.kind === 'hub' ? SHELTERS : HUBS;
  peers.forEach(p => {
    const [x1,y1] = proj(selectedNode.lat, selectedNode.lng);
    const [x2,y2] = proj(p.lat, p.lng);
    const km = hav(selectedNode, p).toFixed(1);
    const isNear = hav(selectedNode, p) === Math.min(...peers.map(q=>hav(selectedNode,q)));
    out += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${isNear ? '#ea7b24' : '#c6b9ab'}" stroke-width="${isNear ? 3 : 1.6}" stroke-dasharray="6 5" opacity="${isNear?0.95:0.55}"/>`;
    if (isNear || selectedNode.kind==='hub' && p.status==='CRITICAL') {
      const mx = (x1+x2)/2, my = (y1+y2)/2;
      out += `<rect x="${mx-24}" y="${my-10}" width="48" height="20" rx="10" fill="#fff" stroke="${isNear?'#ea7b24':'#d9cfc3'}" stroke-width="1.5"/>`;
      out += `<text x="${mx}" y="${my+4}" font-size="10" font-weight="800" fill="#1e1b18" text-anchor="middle">${km} km</text>`;
    }
  });

  // Render shelters
  const shLab = { 'S-YAMUNA-PUSHTA':[-8,-16,'end'], 'S-SEELAMPUR':[14,-10,'start'], 'S-NIZAMUDDIN':[-14,-10,'end'], 'S-SARAI-KALE':[-14,18,'end'], 'S-MAYUR-VIHAR':[14,14,'start'], 'S-KAPASHERA':[16,4,'start'] };
  SHELTERS.forEach(s => {
    const [x,y] = proj(s.lat, s.lng);
    const active = selectedNode.id === s.id;
    const col = s.status==='CRITICAL'?'#ba1a1a':s.status==='AMENDED'?'#ea7b24':'#3b9e5c';
    const [ox,oy,anc] = shLab[s.id];
    out += `<g class="map-node" onclick="pickNode('${s.id}')">`;
    if (active) out += `<circle cx="${x}" cy="${y}" r="18" fill="${col}" opacity="0.22"/>`;
    out += `<circle cx="${x}" cy="${y}" r="${active?10:8}" fill="${col}" stroke="#fff" stroke-width="3"/>`;
    out += `<text x="${x+ox}" y="${y+oy}" font-size="11" font-weight="${active?'800':'700'}" fill="#1e1b18" text-anchor="${anc}" stroke="#fbf7f2" stroke-width="3" paint-order="stroke">${s.short}</text>`;
    out += `</g>`;
  });
  // Render hubs
  const hubLab = { 'H-DWARKA-12':[0,27,'middle'], 'H-ROHINI-7':[18,-8,'start'], 'H-OKHLA-3':[0,28,'middle'], 'H-NOIDA-62':[0,-20,'middle'] };
  HUBS.forEach(h => {
    const [x,y] = proj(h.lat, h.lng);
    const active = selectedNode.id === h.id;
    const [ox,oy,anc] = hubLab[h.id];
    out += `<g class="map-node" onclick="pickNode('${h.id}')">`;
    if (active) out += `<rect x="${x-20}" y="${y-20}" width="40" height="40" rx="12" fill="#ea7b24" opacity="0.25"/>`;
    out += `<rect x="${x-12}" y="${y-12}" width="24" height="24" rx="7" fill="${active?'#1e1b18':'#ea7b24'}" stroke="#fff" stroke-width="3"/>`;
    out += `<text x="${x}" y="${y+4}" font-size="12" font-weight="800" fill="#fff" text-anchor="middle">H</text>`;
    out += `<text x="${x+ox}" y="${y+oy}" font-size="11.5" font-weight="800" fill="#1e1b18" text-anchor="${anc}" stroke="#fbf7f2" stroke-width="3.5" paint-order="stroke">${h.short}</text>`;
    out += `</g>`;
  });
  // Legend
  out += `<text x="20" y="452" font-size="10.5" font-weight="700" fill="#726a62">■ Orange H = Hub (4)   ·   ● Red = Critical   ·   ● Orange = Amended   ·   ● Green = Partial/Normal   ·   Dashed = nearest route</text>`;
  svg.innerHTML = out;

  const ins = document.getElementById('mapInspector');
  if (selectedNode.kind === 'hub') {
    const maxTot = Math.max(...selectedNode.stock.map(s=>s[1]+s[2]+s[3]));
    const rows = selectedNode.stock.map(([lbl, av, al, co, col]) => {
      const tot = av+al+co;
      return `<div><div style="display:flex;justify-content:space-between;font-size:12px;"><b>${lbl}</b><span class="mono">${av} loose${al?` · ${al} bundled`:''}${co?` · ${co} transit`:''}</span></div><div class="stock-bar"><div style="width:${(av/maxTot*100).toFixed(1)}%;background:${col}"></div><div style="width:${(al/maxTot*100).toFixed(1)}%;background:#f5b41e"></div><div style="width:${(co/maxTot*100).toFixed(1)}%;background:#ea7b24"></div></div></div>`;
    }).join('');
    ins.innerHTML = `<div style="display:flex;flex-direction:column;gap:10px;">
      <div style="display:flex;justify-content:space-between;align-items:center;"><span class="kicker">COLLECTION HUB</span><span class="mono" style="font-size:11px;color:var(--muted);">${selectedNode.id}</span></div>
      <h3 style="font-size:19px;">${selectedNode.name}</h3>
      <div class="muted" style="font-size:12px;">${selectedNode.addr} · ${selectedNode.meta}</div>
      <div style="display:flex;flex-direction:column;gap:9px;margin-top:4px;">${rows}</div>
    </div><div style="background:var(--primary-soft);color:var(--primary-text);padding:11px 13px;border-radius:12px;font-size:12.5px;line-height:1.45;">${selectedNode.note}</div>`;
  } else {
    const nearest = HUBS.map(h=>({h, km:hav(selectedNode,h)})).sort((a,b)=>a.km-b.km);
    ins.innerHTML = `<div style="display:flex;flex-direction:column;gap:10px;">
      <div style="display:flex;justify-content:space-between;align-items:center;"><span class="kicker">${selectedNode.status} SHELTER</span><span class="mono" style="font-size:11px;color:var(--muted);">${selectedNode.id}</span></div>
      <h3 style="font-size:19px;">${selectedNode.name}</h3>
      <div class="muted" style="font-size:12px;">${selectedNode.addr} · ${selectedNode.beds} beds</div>
      <div class="card" style="background:var(--bg);padding:12px;"><b>Current Need</b><div style="font-size:14px;color:var(--primary-text);margin-top:4px;font-weight:700;">${selectedNode.ask}</div></div>
      <div><b style="font-size:12px;color:var(--muted);">STRAIGHT-LINE DISTANCES FROM HUBS</b>
      ${nearest.map((n,i)=>`<div style="display:flex;justify-content:space-between;font-size:12.5px;padding:6px 0;border-bottom:1px solid var(--outline);"><span>${i===0?'★ ':''}${n.h.short}</span><b class="mono">${n.km.toFixed(1)} km</b></div>`).join('')}</div>
    </div><div style="background:var(--sage-bg);color:var(--sage-text);padding:11px 13px;border-radius:12px;font-size:12.5px;line-height:1.45;">${selectedNode.note}</div>`;
  }
}
function pickNode(id) { selectedNode = ALL_NODES.find(n=>n.id===id); renderMap(); }
renderMap();

// Slide 4: 10-Volunteer Race Simulator
const RACERS = ['Ananya','Imran','Meera','Tenzin','Priya','Rohan','Kabir','Neha','Vikram','Zoya'];
let lastWinner = null;
function resetRace() {
  lastWinner = null;
  document.getElementById('racerGrid').innerHTML = RACERS.map((n,i)=>`<div class="racer" id="r${i}"><div class="name">V-${String(i+1).padStart(2,'0')} · ${n}</div><div class="state">Ready to tap Claim</div></div>`).join('');
  for (let i=0;i<5;i++) document.getElementById('slot'+i).className = 'tx-slot';
  document.getElementById('raceSummary').textContent = 'Bundle B-CONTEST-1 · status=AVAILABLE · version=0';
  document.getElementById('loserPreview').innerHTML = `<div style="font-size:11px;font-weight:800;color:var(--primary-text);">LIVE LOSER RECOVERY PREVIEW</div><div style="font-size:13px;color:var(--muted);margin-top:4px;">Press <strong>Fire 10 Simultaneous Claims</strong> above to see the exact recovery card losing volunteers receive.</div>`;
}
function fireRace() {
  resetRace();
  const winIdx = Math.floor(Math.random() * 10);
  const withThrottle = document.getElementById('throttleToggle').checked;
  lastWinner = winIdx;
  RACERS.forEach((_,i)=>{ const el=document.getElementById('r'+i); el.className='racer pending'; el.querySelector('.state').textContent='→ TransactWriteItems...'; });
  const order = [...Array(10).keys()].sort(()=>Math.random()-0.5);
  order.forEach((i, step)=>{
    setTimeout(()=>{
      const el = document.getElementById('r'+i);
      if (i === winIdx) {
        el.className = 'racer winner';
        el.querySelector('.state').textContent = '✓ WON · version 0→1 · R-7B75...';
        for (let s=0;s<5;s++) document.getElementById('slot'+s).className = 'tx-slot lit-ok';
        document.getElementById('raceSummary').textContent = `WINNER: ${RACERS[winIdx]} · status=CLAIMED · version=1`;
        document.getElementById('loserPreview').innerHTML = `<div style="font-size:14px;font-weight:800;color:var(--ink);">${RACERS[winIdx]} claimed this first</div>
          <div style="font-size:12px;color:var(--muted);margin:3px 0 8px;">They tapped Claim 0s ago. Nothing was taken from you — the bundle was simply gone.</div>
          <div style="font-size:10px;font-weight:800;color:var(--muted);letter-spacing:0.06em;">3 NEARBY ALTERNATIVES</div>
          <div style="display:flex;gap:6px;margin-top:5px;flex-wrap:wrap;">
            <span class="live-pill" style="background:var(--primary-soft);color:var(--primary-text);">B-7K4 · 60u</span>
            <span class="live-pill" style="background:var(--primary-soft);color:var(--primary-text);">B-2M9 · Take 40</span>
            <span class="live-pill" style="background:var(--primary-soft);color:var(--primary-text);">B-9QF · 20u</span>
          </div>`;
      } else if (withThrottle && (step === 7 || step === 8)) {
        el.className = 'racer throttle';
        el.querySelector('.state').textContent = '⏳ Throttled (25 WCU — NOT a lost race)';
      } else if (step % 3 === 1) {
        el.className = 'racer retry';
        el.querySelector('.state').textContent = '↻ TransactionConflict → retry';
        setTimeout(()=>{
          el.className = 'racer loser';
          el.querySelector('.state').textContent = '✗ [0] ALREADY_CLAIMED';
        }, 420);
      } else {
        el.className = 'racer loser';
        el.querySelector('.state').textContent = '✗ [0] ALREADY_CLAIMED';
        document.getElementById('slot0').className = 'tx-slot lit-fail';
      }
    }, 180 + step * 95);
  });
}
function replayWinner() {
  if (lastWinner === null) { showToast('Fire a race first!'); return; }
  const el = document.getElementById('r'+lastWinner);
  el.querySelector('.state').textContent = '↺ IDEMPOTENT_REPLAY → same run R-7B75...';
  showToast(`${RACERS[lastWinner]}'s retry returned original run (no duplicate!)`);
}
resetRace();

// Slide 5: Stock Invariant Live Sandbox
let inv = { avail: 80, alloc: 20, commit: 0, delivered: 0, recycled: 0, intake: 100, logs: [] };
function invPush(tag, text, tone) {
  inv.logs.unshift({ tag, text, tone });
  if (inv.logs.length > 25) inv.logs.pop();
}
function renderInv() {
  const lhs = inv.avail + inv.alloc + inv.commit + inv.delivered;
  const ok = lhs === inv.intake;
  document.getElementById('eqBox').innerHTML = `
    <span class="eq-chip" style="background:#3b9e5c;">avail ${inv.avail}</span> +
    <span class="eq-chip" style="background:#d69e18;">alloc ${inv.alloc}</span> +
    <span class="eq-chip" style="background:#ea7b24;">commit ${inv.commit}</span> +
    <span class="eq-chip" style="background:#1e5b8c;">delivered ${inv.delivered}</span>
    <span style="font-size:18px;color:#ffba7a;">==</span>
    <span class="eq-chip" style="background:#463e37;">Σ(INTAKE) ${inv.intake}</span>
    <span style="margin-left:6px;font-size:12px;color:#8ee0a9;">${ok?'✓ EXACT':'✗ DRIFT'}</span>
    <span style="font-size:11px;color:#b9aea2;">(recycled: ${inv.recycled} excluded)</span>`;
  const tot = Math.max(1, inv.intake + inv.recycled);
  const seg = (val, bg, lbl) => val === 0 ? '' : `<div class="tank-seg" style="width:${(val/tot*100).toFixed(1)}%;background:${bg};"><span>${val}</span>${val/tot>0.09?`<span style="font-size:9px;opacity:0.88;">${lbl}</span>`:''}</div>`;
  document.getElementById('tankWrap').innerHTML =
    seg(inv.avail, '#3b9e5c', 'AVAIL') + seg(inv.alloc, '#f0b422', 'ALLOC') +
    seg(inv.commit, '#ea7b24', 'COMMIT') + seg(inv.delivered, '#1e5b8c', 'DELIV') +
    seg(inv.recycled, '#8b8279', 'WORN');
  document.getElementById('invLedger').innerHTML = inv.logs.map(l=>`<div class="ledger-row"><b class="mono" style="color:${l.tone};font-size:10.5px;">${l.tag}</b><span style="flex:1;">${l.text}</span></div>`).join('');
}
function invAct(kind) {
  if (kind === 'intake') { inv.avail += 40; inv.intake += 40; invPush('INTAKE', '+40 good blankets → available', '#236b3b'); }
  else if (kind === 'worn') { inv.recycled += 15; invPush('RECYCLED', '+15 WORN blankets → recycling (not dispatchable!)', '#726a62'); }
  else if (kind === 'bundle') {
    if (inv.avail < 20) return showToast('Need 20 available first!');
    inv.avail -= 20; inv.alloc += 20; invPush('BUNDLE_CREATED', '20 moved available → allocated', '#8a3e05');
  } else if (kind === 'split') {
    if (inv.alloc < 13) return showToast('Bundle at least 20 first!');
    invPush('BUNDLE_SPLIT', 'Carved "Take 12" off bundle — 0 stock counters changed!', '#1e1b18');
  } else if (kind === 'claim') {
    if (inv.alloc < 20) return showToast('Need 20 allocated in a bundle!');
    inv.alloc -= 20; inv.commit += 20; invPush('BUNDLE_CLAIMED', '20 moved allocated → committed', '#ea7b24');
  } else if (kind === 'deliverFull') {
    if (inv.commit < 20) return showToast('Claim a 20-unit bundle first!');
    inv.commit -= 20; inv.delivered += 20; invPush('DELIVERED', '20 handed over at shelter gate', '#1e5b8c');
  } else if (kind === 'deliverShort') {
    if (inv.commit < 20) return showToast('Claim a 20-unit bundle first!');
    inv.commit -= 20; inv.delivered += 17; inv.avail += 3;
    invPush('VARIANCE', '3 undelivered returned to available stock', '#ba1a1a');
    invPush('DELIVERED', '17 handed over (short delivery recorded)', '#1e5b8c');
  }
  renderInv();
}
function invReset() {
  inv = { avail: 80, alloc: 20, commit: 0, delivered: 0, recycled: 0, intake: 100, logs: [] };
  invPush('SEEDED', '80 available + 20 allocated == 100 intake', '#236b3b');
  renderInv();
}
invReset();

// Slide 6: Amendment & Guardrail Lab
let amState = { baseB: 40, baseJ: 0, b: 40, j: 0, ver: 0, accepted: null, pushed: false };
function renderAmend() {
  document.getElementById('valBlanket').textContent = amState.b;
  document.getElementById('valJacket').textContent = amState.j;
  document.getElementById('reqVer').textContent = amState.ver;
  const db = amState.b - amState.baseB, dj = amState.j - amState.baseJ;
  const phone = document.getElementById('amendPhone');
  let cardHtml = '';
  if (amState.pushed && (db !== 0 || dj !== 0)) {
    const lines = [];
    if (db !== 0) lines.push(`<div class="diff-line"><span>blanket (adult)</span><b style="color:var(--sage-text);">${db>0?'+':''}${db} (${amState.baseB} → ${amState.b})</b></div>`);
    if (dj !== 0) lines.push(`<div class="diff-line"><span>jacket (child)</span><b style="color:var(--sage-text);">${dj>0?'+':''}${dj} (${amState.baseJ} → ${amState.j})</b></div>`);
    const btns = amState.accepted === null
      ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px;">
           <button class="btn btn-primary btn-sm" style="justify-content:center;" onclick="amState.accepted=true;renderAmend()">Accept new list</button>
           <button class="btn btn-ghost btn-sm" style="justify-content:center;" onclick="amState.accepted=false;renderAmend()">Keep original</button>
         </div>`
      : `<div style="margin-top:10px;padding:8px 10px;border-radius:10px;font-size:12px;font-weight:700;background:${amState.accepted?'var(--sage-bg)':'var(--secondary-soft)'};color:${amState.accepted?'var(--sage-text)':'#694b00'};">${amState.accepted?'✓ Accepted — drop list updated':'Kept original 40 × blanket (adult)'}</div>`;
    cardHtml = `<div class="amend-card">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;"><span class="kicker" style="padding:3px 9px;">Order changed</span><span style="font-size:11px;color:var(--primary-text);font-weight:700;">while driving</span></div>
      <div style="font-weight:800;font-size:15px;margin-bottom:8px;">S-YAMUNA-PUSHTA changed what they need</div>
      ${lines.join('')}
      <p style="font-size:11px;color:var(--muted);margin-top:8px;line-height:1.45;">You are carrying the original load. Accepting changes your drop list; it does not change what is in your van.</p>
      ${btns}
    </div>`;
  } else {
    cardHtml = `<div style="background:#fff;border:1px solid var(--outline-strong);border-radius:16px;padding:16px;">
      <span class="live-pill">On the road</span>
      <div style="font-weight:800;font-size:16px;margin-top:8px;">B-ALT-1 · Imran's Run</div>
      <div style="font-size:12px;color:var(--muted);margin-top:6px;">PICK UP: Sector 12, Dwarka<br/>DROP OFF: Yamuna Pushta, near ISBT</div>
      <div style="font-size:13px;font-weight:700;margin-top:10px;">Carrying: 40 × blanket (adult)</div>
      <div style="font-size:11.5px;color:var(--muted);margin-top:8px;">Adjust quantities on the left and press <b>Push Amendment</b> to trigger the live AppSync card.</div>
    </div>`;
  }
  phone.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;"><b style="font-size:14px;">My run</b><span class="live-pill"><span class="live-dot"></span>live</span></div>${cardHtml}`;
}
function adjAmend(item, d) {
  document.getElementById('amendError').style.display = 'none';
  if (item === 'blanket') amState.b = Math.max(0, amState.b + d);
  else amState.j = Math.max(0, amState.j + d);
  renderAmend();
}
function submitAmend() {
  const err = document.getElementById('amendError');
  if (amState.b < 40) {
    err.style.display = 'block';
    err.textContent = `REFUSED (IN-TRANSIT GUARDRAIL): Cannot cut blanket (adult) to ${amState.b} — 40 units are already committed in a van on the road. Goods in transit cannot be pretended away.`;
    return;
  }
  err.style.display = 'none';
  amState.ver += 1; amState.pushed = true; amState.accepted = null;
  document.getElementById('amendModePill').textContent = `PUSHED v${amState.ver} VIA APPSYNC`;
  renderAmend();
  showToast(`onRequestAmended pushed (version=${amState.ver})`);
}
function tryCutBelow() { amState.b = 25; renderAmend(); submitAmend(); }
function resetAmend() { amState = { baseB: 40, baseJ: 0, b: 40, j: 0, ver: 0, accepted: null, pushed: false }; document.getElementById('amendError').style.display = 'none'; document.getElementById('amendModePill').textContent = 'EDITING LIVE'; renderAmend(); }
renderAmend();

// Slide 7: Split Bundle Slider
function renderSplit() {
  const need = +document.getElementById('splitSlider').value;
  document.getElementById('splitNeedLabel').textContent = need;
  const takeB = Math.min(40, need), takeJ = Math.max(0, need - takeB);
  const remB = 40 - takeB, remJ = 25 - takeJ;
  const rem = 65 - need;
  document.getElementById('splitVisual').innerHTML = need === 65
    ? `<div class="card" style="grid-column:1/-1;background:var(--sage-bg);border-color:var(--sage);text-align:center;">
         <b style="font-size:17px;color:var(--sage-text);">Exact fit — No split needed! Volunteer claims whole bundle B-2M9 (65 units).</b>
       </div>`
    : `<div class="card" style="background:var(--bg);">
         <div style="font-size:11px;font-weight:800;color:var(--muted);">ORIGINAL BUNDLE</div>
         <b style="font-size:18px;">B-2M9 · 65 units</b>
         <div style="font-size:13px;margin-top:6px;">40 × blanket (adult)<br/>25 × jacket (adult)</div>
         <div class="mono" style="font-size:11px;color:var(--primary-text);margin-top:8px;">status: AVAILABLE · allocated</div>
       </div>
       <div class="card" style="background:var(--primary-soft);border-color:var(--primary);">
         <div style="font-size:11px;font-weight:800;color:var(--primary-text);">NEW SPLIT → CLAIMED</div>
         <b style="font-size:18px;">Take ${need} → B-NEW</b>
         <div style="font-size:13px;margin-top:6px;">${takeB} × blanket (adult)${takeJ?`<br/>${takeJ} × jacket (adult)`:''}</div>
         <div class="mono" style="font-size:11px;color:var(--sage-text);margin-top:8px;">0 stock rows touched!</div>
       </div>
       <div class="card" style="background:var(--sage-bg);border-color:var(--sage);">
         <div style="font-size:11px;font-weight:800;color:var(--sage-text);">REMAINDER STAYS ON BOARD</div>
         <b style="font-size:18px;">B-2M9 · ${rem} left</b>
         <div style="font-size:13px;margin-top:6px;">${remB?`${remB} × blanket (adult)`:''}${remB&&remJ?'<br/>':''}${remJ?`${remJ} × jacket (adult)`:''}</div>
         <div class="mono" style="font-size:11px;color:var(--sage-text);margin-top:8px;">Still allocated at Okhla Ph 3</div>
       </div>`;
}
renderSplit();

// Slide 8: Screenshot Hotspot Explorer
const SHOTS = [
  { label: 'Sign-In', src: 'presentation_assets/live_shots/auth-desktop.png', title: 'Entry Screen — Role-Routed Cognito Auth', pins: [
    { x: 50, y: 17, t: '1. Hero Relief Van Branding', d: 'Warm, field-ready design tokens built on Plus Jakarta Sans & Stitch palette — calm clarity for 9 PM dispatch.' },
    { x: 50, y: 46, t: '2. Role Comes From Cognito', d: 'Sign-in reads custom:role on the user pool token; no client-side role picker on login so volunteers can\'t hop into Hub Console.' },
    { x: 50, y: 55, t: '3. Zero Guest Access', d: 'unauthenticated_identities_enabled = false. Anonymous callers cannot reach AppSync at all.' }
  ]},
  { label: 'Hub Intake', src: 'presentation_assets/live_shots/hub-intake.png', title: 'Hub Console — Fast Keypad Intake', pins: [
    { x: 24, y: 36, t: '1. WORN Condition Rule', d: 'Selecting "worn" logs the intake to the recycle bucket — it never enters dispatchable available stock.' },
    { x: 50, y: 65, t: '2. Standing, One-Handed Keypad', d: 'Designed for a hub manager with a queue of donors at 6 AM — quick-add presets (10 / 25 / 50 / 100) + big tap targets.' },
    { x: 75, y: 4, t: '3. Live AppSync Status', d: 'Green "live" pill confirms real-time GraphQL subscription connection.' }
  ]},
  { label: 'Hub Stock', src: 'docs/screenshots/hub-stock.png', title: 'Hub Console — Stock Board', pins: [
    { x: 25, y: 24, t: '1. Donor Shortage Alert', d: 'Compares live hub stock against open city requests (e.g. 25 jackets needed, 18 on hand) so hubs tell donors what to bring.' },
    { x: 79, y: 12, t: '2. Four One-Handed Tabs', d: 'Intake (keypad + WORN recycling), Stock, Bundles (allocates loose goods), and append-only Activity ledger.' },
    { x: 72, y: 50, t: '3. Split Stock Counters', d: 'Every SKU shows loose (green), bundled (yellow), and in-transit (orange) — updated only by conditional deltas.' }
  ]},
  { label: 'Shelter', src: 'presentation_assets/live_shots/shelter-desktop.png', title: 'Shelter Console — Live Requests & Diffs', pins: [
    { x: 30, y: 26, t: '1. Post Need with Priority', d: 'Shelters specify exact SKU quantities, priority (CRITICAL/HIGH/NORMAL) and deadline.' },
    { x: 36, y: 74, t: '2. Stored Amendment Diff', d: 'Last change is computed server-side (-15 blanket, +15 jacket, newly asked for) so UI, sub & ledger never disagree.' },
    { x: 80, y: 67, t: '3. Guardrailed "Change" Flow', d: 'Amending bumps version (failing in-flight claims as REQUEST_CHANGED) and refuses cuts below committedQty in vans.' }
  ]},
  { label: 'Race Loser', src: 'presentation_assets/generated/phone_race_loser_top.png', title: 'Volunteer Board — Lost Race Recovery', pins: [
    { x: 50, y: 28, t: '1. Names Who Won & When', d: 'Index [0] cancellation returns ALREADY_CLAIMED plus claimedByName & claimedAt from DynamoDB — never a bare toast.' },
    { x: 50, y: 45, t: '2. Ranked Alternatives', d: 'Server returns up to 3 alternative bundles ranked by distance, each claimable in one tap ("Take this").' },
    { x: 64, y: 10, t: '3. Live AppSync Badge', d: 'onBundleChanged pushes claimed bundles off every open volunteer screen without refreshing.' }
  ]},
  { label: 'Take 40 Split', src: 'presentation_assets/generated/phone_take_40.png', title: 'Volunteer Board — Split Offer (B-2M9)', pins: [
    { x: 76, y: 31, t: '1. "Take 40" Action', d: 'B-2M9 holds 65 units (40 blankets + 25 jackets), exceeding Yamuna Pushta\'s 60-unit need. Calls splitBundle first!' },
    { x: 40, y: 41, t: '2. Remainder Explained', d: 'Plain copy explains that 25 units stay at Okhla Phase 3 for another volunteer — zero stock counters change.' }
  ]},
  { label: 'Amendment Card', src: 'docs/screenshots/amendment-card.png', title: 'My Run — Mid-Route Amendment Card', pins: [
    { x: 75, y: 38, t: '1. Server-Computed Diff', d: 'Exact change stored on the request (+6 jacket child, 0 → 6), so the card, subscription & ledger never disagree.' },
    { x: 50, y: 49, t: '2. Honest Driver Choice', d: 'Accept the new list OR Keep the original. Drivers are never silently rerouted mid-route!' },
    { x: 72, y: 61, t: '3. Custody Status Pill', d: 'Only shows delivery form after startRun transitions RUN#CLAIMED → RUN#IN_PROGRESS.' }
  ]}
];
let curShot = 0, curPin = 0;
function renderShots() {
  document.getElementById('shotTabs').innerHTML = SHOTS.map((s,i)=>`<button class="pill ${i===curShot?'active':''}" onclick="curShot=${i};curPin=0;renderShots()">${s.label}</button>`).join('');
  const s = SHOTS[curShot];
  const wrap = document.getElementById('shotWrap');
  wrap.innerHTML = `<img src="${s.src}" alt="${s.title}" />` + s.pins.map((p,i)=>`<button class="hotspot ${i===curPin?'active':''}" style="left:${p.x}%;top:${p.y}%;" onclick="curPin=${i};renderShots()">${i+1}</button>`).join('');
  const pin = s.pins[curPin];
  document.getElementById('shotExplain').innerHTML = `<div style="display:flex;flex-direction:column;gap:10px;">
    <span class="kicker">ACTUAL SCREENSHOT</span>
    <h3 style="font-size:19px;">${s.title}</h3>
    <div style="display:flex;flex-direction:column;gap:8px;margin-top:4px;">
      ${s.pins.map((p,i)=>`<div onclick="curPin=${i};renderShots()" style="cursor:pointer;padding:11px 13px;border-radius:12px;border:1.5px solid ${i===curPin?'var(--primary)':'var(--outline)'};background:${i===curPin?'var(--primary-soft)':'var(--bg)'};">
        <b style="font-size:13px;">${p.t}</b>
        <div style="font-size:12px;color:var(--muted);margin-top:3px;line-height:1.45;">${p.d}</div>
      </div>`).join('')}
    </div>
  </div><a class="btn btn-dark btn-sm" style="justify-content:center;" href="https://main.d2c6lmokmarfkc.amplifyapp.com" target="_blank" rel="noopener">Open This Live App ↗</a>`;
}
renderShots();

// Slide 9: AWS $0 Architecture & Single-Table Keys
const AWS = [
  { name: 'Amplify Gen 2', sub: 'CDK + Config', d: 'Defines Cognito, AppSync, 8 Lambdas & raw CDK DynamoDB table (avoiding a.model() one-table-per-model). One shared sandbox in ap-south-1.' },
  { name: 'DynamoDB', sub: '1 Table · 1 GSI', d: 'PROVISIONED 15 RCU / 15 WCU base + 10/10 GSI1 = exact 25/25 always-free limit! No PITR, no Streams, no on-demand bill.' },
  { name: '8 Lambdas', sub: 'Write Path', d: 'Every mutation runs server-side: claimBundle, splitBundle, createDonationIntake, createBundle, createRequest, amendRequest, startRun, confirmDelivery.' },
  { name: 'AppSync GraphQL', sub: 'JS Reads + 2 Subs', d: 'Reads hit DynamoDB directly via JS resolvers (no Lambda hop). Two subscriptions: onBundleChanged & onRequestAmended.' },
  { name: 'Amazon Cognito', sub: 'No Guest Access', d: 'Email sign-in with custom:role routing into Hub / Shelter / Volunteer console. unauthenticated_identities_enabled = false.' },
  { name: 'CloudWatch + Budget', sub: '1-Day · $1 Alarm', d: 'All 10 log groups pinned to 1-day retention. AWS Budget blanket-run-zero triggers alert at $1.00.' }
];
const KEYS = [
  ['Hub / Shelter / Vol', 'HUB#<id> / SHELTER# / VOL#', 'META', 'Directory rows ride GSI1 as ORG#HUB#<city> so "list hubs" is a Query, never a Scan.'],
  ['Stock (per SKU)', 'HUB#<id>', 'STOCK#<cat>#<size>', 'Holds available, allocated, committed, recycle, version. Updated ONLY by ADD deltas!'],
  ['Bundle', 'HUB#<id>', 'BUNDLE#<id>', 'GSI1PK = STATUS#<status>#<city>. Claiming flips status → leaves every board immediately.'],
  ['Request', 'SHELTER#<id>', 'REQ#<id>', 'Monotonic version + stored amendmentDiff. Cuts below committedQty are refused.'],
  ['Run', 'VOL#<id>', 'RUN#<status>#<id>', 'Status lives IN the sort key! startRun does Delete + Put in one atomic transaction.'],
  ['Ledger Event', 'LEDGER#<hubId>', '<iso8601>#<eventId>', 'Append-only audit record written inside the same transaction that moved stock.'],
  ['Idempotency', 'IDEM#<key>', 'RESULT', '3-state gate (absent → IN_PROGRESS → DONE) with 24h TTL + SHA-256 derived runId.']
];
let curAws = 1, curKey = 2;
function renderAws() {
  document.getElementById('awsGrid').innerHTML = AWS.map((a,i)=>`<button class="arch-node ${i===curAws?'active':''}" onclick="curAws=${i};renderAws()"><b style="font-size:13.5px;display:block;">${a.name}</b><span class="mono" style="font-size:11px;color:var(--muted);">${a.sub}</span></button>`).join('');
  document.getElementById('awsDetail').innerHTML = `<b style="color:var(--primary-text);">${AWS[curAws].name}</b> — ${AWS[curAws].d}`;
  document.getElementById('keyRows').innerHTML = KEYS.map((k,i)=>`<div class="key-row ${i===curKey?'active':''}" onclick="curKey=${i};renderAws()"><b>${k[0]}</b><span class="mono">${k[1]}</span><span class="mono">${k[2]}</span></div>`).join('');
  document.getElementById('keyNote').innerHTML = `<b style="color:var(--secondary);">${KEYS[curKey][0]}:</b> ${KEYS[curKey][3]}`;
}
renderAws();

// Slide 10: Demo Accounts
const ACCTS = [
  ['Hub Console', 'e2e-hub@blanketrun.test', 'Dwarka Sec 12'],
  ['Shelter Console', 'e2e-shelter@blanketrun.test', 'Nizamuddin'],
  ['Volunteer 1', 'e2e-volunteer@blanketrun.test', 'Race window A'],
  ['Volunteer 2', 'e2e-volunteer2@blanketrun.test', 'Incognito window B']
];
document.getElementById('demoAccts').innerHTML = ACCTS.map(([role, email, note])=>`
  <button onclick="copyText('${email}','Copied ${role}!')" style="text-align:left;cursor:pointer;background:var(--bg);border:1px solid var(--outline-strong);border-radius:12px;padding:10px 12px;font-family:inherit;">
    <b style="font-size:12.5px;display:block;">${role} <span style="color:var(--muted);font-weight:500;">· ${note}</span></b>
    <span class="mono" style="font-size:11px;color:var(--primary-text);">${email}</span>
  </button>`).join('');

renderChrome();
</script>
</body>
</html>
"""

with open(OUT_HTML, "w", encoding="utf-8") as f:
    f.write(HTML)
print("Wrote", OUT_HTML, f"({os.path.getsize(OUT_HTML):,} bytes)")
