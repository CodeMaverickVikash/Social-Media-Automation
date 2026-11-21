# Monavi Collection — Social Media Automation

**Social media run by Claude Code AI.** You give a skill command and a few words. Claude Code, the AI, does the whole job: plans the content, renders on-brand **posts, stories and reels** for Instagram, Facebook and WhatsApp from your product photos, writes the captions, checks quality and brand rules, schedules it and opens a **pull request**. You review the PR. When it is **merged**, GitHub Actions **schedules it in Buffer** automatically. The only manual step is sharing the WhatsApp files, because Buffer has no WhatsApp support.

**You decide, the AI does the work.** Nothing reaches Buffer until you merge. It never invents prices, offers, addresses or hours.

```
 Product photo + "kurta pajama for men, festive"
          │
          ▼  (Claude Code skills)
 ┌──────────────────────────────────────────────────────────────┐
 │ import photo → render post/story/square → render reel       │
 │ → captions per platform → quality check → PR                │
 └──────────────────────────────────────────────────────────────┘
          │  review creatives + captions + times in the PR
          ▼  merge to main
 GitHub Action → Buffer (media served from this public repo via jsDelivr) → Instagram + Facebook
                                       └─ WhatsApp files listed for manual sharing
```

---

## 1. How to use it

**Skills are the commands.** You type a skill in Claude Code and Claude does everything else: the terminal commands, the rendering, the Git work and the PR. You never run `npm` or `git` yourself. Full guide with use cases and examples: **[docs/SKILLS.md](docs/SKILLS.md)**.

| I want to… | Type |
|---|---|
| Get ready for the first time, or fix a broken setup | `/setup-social-automation` |
| Decide what to post this week or month | `/plan-social-content December` |
| **Make posts, stories and a reel from a product photo** | **`/create-social-content <photos> <product> for <who>, <occasion>`** |
| Make a poster (greeting, offer, announcement) | `/create-social-poster Diwali greeting for the whole family` |
| Make a Facebook cover or event banner | `/create-social-banner Facebook cover for the wedding collection` |
| Change something in an open PR | `/edit-social-content <slug> make the headline shorter` |
| See what is pending, scheduled, or due on WhatsApp today | `/check-social-status` |
| Free disk space | `/clean-social-output` |
| Post something urgent right now | `/publish-social-now` |

You can also describe what you want in your own words and Claude picks the skill.

### Brand Web: manage multiple local brand libraries

[`brand-web/`](brand-web/) is a separate local React workspace for managing brand files and visual assets. It leaves Monavi's existing publishing automation intact while allowing you to create a folder for another brand.

- **Monavi** opens its existing `brand/`, `assets/models/`, and `assets/photos/` library.
- **New brands** are created in `brands/<brand-id>/` with their own `brand.json` and `assets/` folder.
- Use **Brand details** to edit the brand JSON and **Asset library** to upload logos, images, videos, and fonts (up to 25 MB each).
- The app only binds to `127.0.0.1`; it neither publishes content nor sends assets to an external service.

The web app can be launched directly from the root project:
- **`npm run brand:web`**: opens the built production app locally on `http://127.0.0.1:4011`.
- **`npm run brand:dev`**: launches the live Vite development server on `http://localhost:5173`.
- **`npm run brand:build`**: builds the React production bundle in `brand-web/dist/`.

**Prefer Google Antigravity?** The same commands work there. Open this folder in Antigravity and type the same `/skill-name`. See **[docs/ANTIGRAVITY.md](docs/ANTIGRAVITY.md)**.

### A normal week: 3 steps

**① Make.** One command per piece:
```
/create-social-content D:\shoot\kurta-01.jpg D:\shoot\kurta-02.jpg kurta pajama for men, festive, post on 20 Nov
```
Everything else is automatic: readiness check → photo import → post, story, square and reel → captions per platform → quality check → brand review → schedule → **PR**. Claude replies with the PR link and a preview. Anything you don't say gets a default: all platforms, and evening posting times in India time.

**② Review in the PR** (GitHub → the PR → *Files changed*). Fix small things right there: caption text in `output/<platform>/<slug>/caption.txt`, times in `content/schedule/<slug>.json`. For anything about the images (headline, layout, photo, reel), type `/edit-social-content <slug> <what to change>`. Claude re-renders and updates the same PR.

**③ Merge.** Instagram and Facebook are scheduled in Buffer automatically. Each day, `/check-social-status today` lists the **WhatsApp** files and captions to share by hand (Status, broadcast).

### Set up once

Type `/setup-social-automation`. Claude checks the machine, GitHub access and Buffer channels, fixes what it can and tells you what only you can do:

- [ ] Write access to this repo for the GitHub account Claude uses
- [ ] Repo secret `BUFFER_API_KEY` (§5). Never paste it into the chat
- [ ] Instagram and the Facebook Page connected in Buffer
- [ ] Store contact details in `brand/brand.json → contact` (phone, address, hours). Claude fills them from what you tell it

`/create-social-content` runs the same check first and stops before rendering if anything blocking is missing.

**Rule:** posts and reels are always made through the skills, never by hand.

### What you get

```
output/
├── instagram/<slug>/  ig-feed.jpg  story.jpg  square.jpg  reel.mp4  reel-cover.jpg  caption.txt
├── facebook/<slug>/   ig-feed.jpg  story.jpg  square.jpg  reel.mp4  reel-cover.jpg  caption.txt
├── whatsapp/<slug>/   story.jpg  square.jpg  reel.mp4  reel-cover.jpg  caption.txt
└── _masters/<slug>/   manifest-post.json  manifest-reel.json  (+ 2× PNG masters, not committed)
```

| File | Size | Used for |
|---|---|---|
| `ig-feed.jpg` | 1080×1350 (4:5) | Instagram and Facebook feed post |
| `story.jpg` | 1080×1920 (9:16) | Instagram/Facebook Story, WhatsApp Status |
| `square.jpg` | 1080×1080 | WhatsApp broadcast / catalogue, carousels |
| `reel.mp4` | 1080×1920, H.264, 30fps | Instagram/Facebook Reel, WhatsApp Status video |

---

## 2. Skills and agents

Every command, with its use cases, examples and what it does and never does, is in **[docs/SKILLS.md](docs/SKILLS.md)**. In short:

| Command | Use it to |
|---|---|
| `/setup-social-automation` | Check and repair the setup (tools, GitHub access, Buffer channels) |
| `/plan-social-content` | Plan a week, month or festival and get a shoot list for the store |
| **`/create-social-content`** | **Make the full per-platform set from a product photo and open the PR** |
| `/create-social-poster` | Greeting, offer or announcement poster (with or without a photo) |
| `/create-social-banner` | Facebook Page cover or event banner |
| `/edit-social-content` | Change, reschedule or cancel content in an open PR |
| `/check-social-status` | See what is pending, scheduled, and due on WhatsApp today |
| `/clean-social-output` | Free disk space (only regenerable files) |
| `/publish-social-now` | Urgent one-off post outside the PR flow |

Steps these run for you (hidden from the `/` menu, but you can still ask for them in words): `monavi-brand-rules`, `render-social-post`, `render-social-reel`, `write-social-captions`, `open-content-pr`.

### Agents (`.claude/agents/`)

| Agent | What it does |
|---|---|
| `monavi-content-strategist` | Plans a week, month or season: occasions (festival dates verified), product/audience mix, slugs, deliverables, posting times. Plans only |
| `caption-writer` | Writes `caption.txt` per platform by following `write-social-captions`. Useful for captioning several slugs in parallel |
| `monavi-brand-guardian` | Reviews a slug's renders, captions and facts, and runs `check:media`. Returns PASS / CHANGES-REQUIRED / ESCALATE. **A PASS is required before `open-content-pr`** |

## 3. Supported products

Defined in [`brand/brand.json → products`](brand/brand.json). Add more any time.

| Men | Women | Kids |
|---|---|---|
| Kurta Pajama · Sherwani · Nehru Jacket · Shirt | Lehenga · Saree · Anarkali · Kurti · Salwar Suit · Gown | Ethnic Set · Kurta Pajama · Frock |

## 4. Photorealistic Post Creation & Photo Requirements

Monavi Collection's pipeline is specifically engineered to produce crisp, photorealistic, brand-aligned social media creatives for Instagram, Facebook, and WhatsApp.

### How Photorealistic Posts Are Created

#### 1. Real Photography Workflow (Primary & Recommended)
When high-resolution product or model photos are provided:
- **`overlay` layout:** Used for **model photography**. Preserves the real, high-resolution photo full-bleed across the canvas with subtle ambient brand grading, serif typography, and foil badges.
- **`arch` & `split` layouts:** Used for **product-only shots** (mannequins, hangers, flat lays), placing the real photo inside architectural arch frames or editorial split cards.
- **Zero-Pixelation Quality Bar:** Output is never upscaled. If an original photo does not meet platform dimensions, the render stops rather than generating a blurry graphic (`npm run check:media` QA gate).

#### 2. AI-Generated Photorealistic Imagery (When No Physical Photo Exists)
When physical photography is not yet available:
- **Generation:** High-resolution photorealistic fashion photography (realistic fabric textures, embroidery, lighting, and model presentation) can be generated by AI subagents or tools.
- **Importing:** Images are imported with the `--ai-generated` flag:
  ```bash
  npm run import:photo -- "<path-to-image>" --slug <slug> --ai-generated
  ```
- **Compliance & Metadata:** The pipeline creates an accompanying `.ai.json` sidecar, respects Meta's realistic AI disclosure requirements (`aiDisclosure`), and audits the creative through `monavi-brand-guardian`.
- **Vector Illustration Fallback:** For mood/campaign posts without external dependencies, `npm run draw:product` creates local vector fashion illustrations for the `arch` layout.

### Multi-Platform Deliverable Set

For every post created, the pipeline generates:
- **Instagram / Facebook Feed:** 4:5 portrait (`1080×1350 px`)
- **Stories & WhatsApp Status:** 9:16 vertical (`1080×1920 px`)
- **WhatsApp / Facebook Square:** 1:1 square (`1080×1080 px`)
- **Motion Reel:** 9:16 MP4 (`1080×1920`, H.264, 30fps) with Ken Burns motion, text transitions, and audio
- **Platform Captions:** Custom tailored captions saved in `output/<platform>/<slug>/caption.txt`
- **Automated QA & Brand Review:** Passes `check:media` and `monavi-brand-guardian` before opening a pull request

### Photo Resolution Requirements (No Pixelation)

| Use | Minimum photo | Best |
|---|---|---|
| Feed post with a model (full-bleed) | 1080×1350 | 2160×2700+ |
| Story / Status (full-bleed) | 1080×1920 | 2160×3840+ |
| Product in arch frame | ~1000 px on the short side | 2000 px+ |
| Reel (each scene) | **1166×2074 portrait** | 2333×4147+ |

Tips: send **original camera files** (not WhatsApp-forwarded or screenshot copies), and shoot portrait for stories and reels.
`npm run import:photo -- "<photo>" --slug <slug>` tells you exactly what each photo can be used for.

---

## 5. Setup

### Local machine (one time)
```bash
# Node.js ≥ 22.18 (24 recommended)
npm install                       # also downloads ffmpeg
npx playwright install chromium   # renderer
```
No `.env` file is used. The Buffer API key lives **only** in GitHub (see below).

### Buffer
1. Connect your Instagram (Business/Creator) and Facebook Page in Buffer.
2. Create an API key: https://publish.buffer.com/settings/api
3. Save it as the GitHub secret `BUFFER_API_KEY` (next section). Don't put it in any file.
4. GitHub → **Actions → List Buffer channels → Run workflow**. Copy the JSON from the run summary into `config/buffer-channels.json` and commit it (channel ids are not secret). Re-run this whenever you connect a new account in Buffer.

### Media hosting: none needed (public repo)
Buffer can only publish media from a **public URL**. Because this repository is public, the committed files are served through the **jsDelivr CDN**, pinned to the merge commit:
```
https://cdn.jsdelivr.net/gh/<owner>/<repo>@<commit>/output/instagram/<slug>/reel.mp4
```
These links are permanent, cached, and served with the correct `image/*` / `video/mp4` types.
- The repo **must stay public**. If it goes private, Buffer can't fetch the media.
- jsDelivr serves files up to **20 MB**. `check:media` enforces this; keep reels ≤ ~30s (typically 5–10 MB).
- Don't delete or rewrite (force-push) commits that scheduled posts point to before those posts are published.

### GitHub repository secret
Settings → Secrets and variables → Actions → **New repository secret**:

| Secret | Value |
|---|---|
| `BUFFER_API_KEY` | Buffer API key |

Secrets stay private in a public repo: values are encrypted, never shown, masked as `***` in logs, and not given to PRs from forks. Only give write access to people you trust, and protect `main`.

Recommended: protect `main` (require a PR and a passing **Content check**).

---

## 6. Publishing flow (PR → merge → Buffer)

1. The `open-content-pr` skill adds a schedule plan, `content/schedule/<slug>.json`:
   ```json
   {
     "slug": "kurta-pajama-festive-2026-11",
     "items": [
       { "kind": "post",  "platforms": ["instagram", "facebook"], "at": "2026-11-20T19:00:00+05:30" },
       { "kind": "story", "platforms": ["instagram", "facebook", "whatsapp"], "at": "2026-11-20T19:05:00+05:30" },
       { "kind": "reel",  "platforms": ["instagram", "facebook", "whatsapp"], "at": "2026-11-21T19:30:00+05:30" }
     ]
   }
   ```
   Leave out `at` to use the next free Buffer queue slot. Add `"draft": true` to create a Buffer draft instead.
2. **PR opened** → the **Content check** action validates the plan: files, captions, media QA, future times, no draft renders, channels configured. It then shows a dry run of what will be scheduled.
3. **Review** the images and video in the PR's *Files changed* tab.
4. **Merge** → the **Schedule content in Buffer** action creates the Buffer posts (media links point to the merged commit) and lists the WhatsApp files to share by hand in the run summary.

Important:
- **Plans are immutable once merged.** Only *new* plan files are scheduled, so edits never create duplicate posts. To change a scheduled post, edit it in Buffer.
- If a run partly fails, re-run it from Actions → *Schedule content in Buffer* → **Run workflow**, with `skip` set to the items that already succeeded.
- **WhatsApp:** Buffer doesn't support it. Share `output/whatsapp/<slug>/` files manually (Status / broadcast / catalogue).
- **AI label:** the AI-generated flag is never sent to Buffer by default (opt in with `--ai-disclosure`). Meta can still apply its own "AI info" label based on its detection, and Meta requires disclosure for photorealistic AI video.

---

## 7. Internal tools (Claude runs these for you)

You don't type these. The skills call them, and this list is for debugging and for working on the tooling itself.

```bash
npm run import:photo -- "<photo>" [...] --slug <slug>     # import + resolution report (--ai-generated for AI images)
npm run draw:product -- --slug <slug> --product <id>         # Claude-drawn illustration when there is no photo
npm run render:post  -- content/posts/<slug>.json          # render images (all formats in the brief)
npm run render:reel  -- content/reels/<slug>.json [--draft] # render reel (--draft = fast preview, not publishable)
npm run check:media  -- output/instagram/<slug>             # QA delivered files
npm run plan -- validate content/schedule/<slug>.json       # validate a schedule plan
npm run plan -- run --files content/schedule/<slug>.json --dry-run
npm run buffer -- channels [--save]                         # list / save Buffer channels
npm run buffer -- post --slug <slug> --kind post --platforms instagram --dry-run   # one-off (files must be pushed)
npm run doctor                                              # readiness check (used by /setup-social-automation and /create-social-content)
npm run clean:output -- [--slug <slug>] [--dry-run]       # delete regenerable files only (used by /clean-social-output); --help for flags
npm run clean:content -- [--drafts] [--slug <slug>] [--dry-run]   # finished plans, abandoned drafts, broken briefs (used by /clean-social-output)
npm run clean:merged -- [--apply] [--grace <days>] [--slug <slug>]   # finished (merged + posted) content (used by /clean-social-output)
npm run clean:branches -- [--dry-run]                       # delete local content/tooling/cleanup branches whose PR is merged (used by /clean-social-output)
npm run typecheck
```

## 8. Repository layout

```
brand/            brand.json (tokens + products), tokens.css, README.md (guide), voice.md, fonts/, logo/, elements/, mockups/, reference-posts/
content/          posts/, reels/ (creative briefs) · schedule/ (Buffer plans)
assets/           photos/<slug>/ (imported photos) · audio/ (licensed music only)
output/           instagram/ facebook/ whatsapp/ (delivery files + captions) · _masters/
scripts/          TypeScript tooling (run directly by Node, no build)
.claude/skills/   Claude Code skills
.agents/ + AGENTS.md  Antigravity copies of the skills, agents and rules (generated by `npm run sync:antigravity`, do not edit)
.claude/agents/   Claude Code agents (monavi-content-strategist, caption-writer, monavi-brand-guardian)
.github/workflows content-check.yml · schedule-on-merge.yml
config/           buffer-channels.json (Buffer channel ids)
```

Brand guide: [brand/README.md](brand/README.md) · Voice and captions: [brand/voice.md](brand/voice.md)
