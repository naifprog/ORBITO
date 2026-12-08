/**
 * Independent audit of every campaign level (design QA; nothing here is bundled into the game).
 *   node tools/level-audit.ts [--md docs/LEVEL_AUDIT.md] [--json path]
 *
 * For each level, on top of src/levels/analysis.ts (timing windows, order trap, obvious move, decoys):
 *  - shortcut: can fewer actions than the reference earn 3★? (every single control swept over time;
 *    the reference minus any one action, with the following action re-timed ±60 ticks)
 *  - inert elements: fans/platforms/bubbles/portals/hazards whose removal changes nothing for the
 *    reference run, the obvious move and doing nothing (pure decoration)
 *  - reaction demand: a timed first action whose 3★ window closes before the player had 0.6 s
 *    after the level auto-started (levels start immediately on entry)
 *  - similarity: pairs whose mechanics, action sequence and trajectory shape nearly match
 *  - fairness floors on the narrowest windows (ms), stricter for regular than challenge levels
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { replay, Simulation, DT } from '../src/core/sim.ts';
import type { LevelData, TimedAction } from '../src/core/types.ts';
import { analyze, findShortcut } from '../src/levels/analysis.ts';
import { LEVELS } from '../src/levels/campaign.ts';
import { isStaticStart } from '../src/game/hint.ts';

export const FLOOR = {
  regular: { win: 16, three: 12 }, // ticks: 133 ms / 100 ms
  boss: { win: 13, three: 10 }, //      108 ms / 83 ms
  reactionTicks: 72, //               0.6 s
};

const ms = (t: number) => Math.round(t * DT * 1000);

type Kind = 'fans' | 'platforms' | 'bubbles' | 'portals' | 'hazards';
function inert(d: LevelData, sol: TimedAction[]): string[] {
  const runs = (x: LevelData) => [sol, sol.map((e, i): TimedAction => [i, e[1]]), [] as TimedAction[]].map((ev) => {
    const r = replay(x, ev); return `${r.outcome}/${r.failReason}/${r.endTick}/${r.stars}`;
  }).join('|');
  const base = runs(d);
  const wBase = analyze(d, sol).windows.map((q) => `${q.win}/${q.three}`).join(';');
  const out: string[] = [];
  for (const k of ['fans', 'platforms', 'bubbles', 'portals', 'hazards'] as Kind[]) {
    (d[k] as unknown[]).forEach((_, i) => {
      // a removed switchable fan would shift fan indices in the solution: skip those (they are controls)
      if (k === 'fans' && (d.fans[i][6] ?? 0) > 0) return;
      if (k === 'bubbles') return; // bubbles are controls (pop)
      const x = { ...d, [k]: (d[k] as unknown[]).filter((__, j) => j !== i) } as LevelData;
      if (runs(x) !== base) return;
      // still shapes the puzzle if it narrows the room for error (e.g. a hazard beside the path)
      const w = (z: LevelData) => analyze(z, sol).windows.map((q) => `${q.win}/${q.three}`).join(';');
      if (w(x) === wBase) out.push(`${k.slice(0, -1)}#${i}`);
    });
  }
  return out;
}

function path(d: LevelData, sol: TimedAction[]): [number, number][] {
  const sim = new Simulation(d);
  const ev = [...sol].sort((a, b) => a[0] - b[0]);
  const P: [number, number][] = [];
  let i = 0;
  while (sim.state.outcome === 'running') {
    while (i < ev.length && ev[i][0] <= sim.state.tick) { sim.queue(ev[i][1]); i++; }
    sim.step();
    P.push([sim.state.px, sim.state.py]);
  }
  return Array.from({ length: 24 }, (_, k) => P[Math.min(P.length - 1, Math.floor((k / 23) * (P.length - 1)))]);
}

export interface LevelAudit {
  n: number; id: string; name: string; boss: boolean; score: number; actions: number; mechanics: string[];
  win: number | null; three: number | null; winMs: number | null; threeMs: number | null;
  orderTrap: boolean; naiveFails: boolean; decoys: number;
  shortcut: string | null; inert: string[]; reaction: boolean; similarTo: number[];
  think: number; issues: string[]; notes: string[]; verdict: 'keep' | 'review';
}

export function auditAll(): LevelAudit[] {
  const sig: { n: number; key: string; p: [number, number][] }[] = [];
  const out: LevelAudit[] = [];
  for (const l of LEVELS) {
    const d = l.data, sol = l.solution;
    const a = analyze(d, sol);
    const fin = (x: number) => (Number.isFinite(x) ? x : null);
    const floor = l.boss ? FLOOR.boss : FLOOR.regular;
    const issues: string[] = [];
    if (Number.isFinite(a.tightestWin) && a.tightestWin < floor.win) issues.push(`win window ${a.tightestWin} < ${floor.win} ticks`);
    if (Number.isFinite(a.tightest3) && a.tightest3 < floor.three) issues.push(`3★ window ${a.tightest3} < ${floor.three} ticks`);
    const w0 = a.windows[0];
    const reaction = !isStaticStart(d.start, d.ropes) && !!w0 && w0.timed && !!w0.three && w0.tick + w0.three[1] < FLOOR.reactionTicks;
    // moving starts are covered by the reading pause (src/ui/app.ts READING_PAUSE_S): noted, not a defect
    const notes: string[] = [];
    if (reaction) notes.push('moving start (reading pause)');
    const sc = findShortcut(d, sol);
    if (sc) issues.push(`shortcut: ${sc}`);
    const ine = l.n <= 10 ? [] : inert(d, sol); // tutorial originals are kept verbatim
    if (ine.length) notes.push(`decor: ${ine.join(', ')}`);
    // thinking load: decisions that need reading the level, not just reflexes
    const kinds = new Set(sol.map((e) => e[1].split(':')[0])).size;
    const think = Math.round((2 * (a.orderTrap ? 1 : 0) + 1.5 * (a.naiveFails ? 1 : 0) + a.decoys + 0.75 * sol.length + kinds + 0.25 * a.mechanics.length) * 100) / 100;
    const key = `${a.mechanics.join(',')}|${sol.map((e) => e[1].split(':')[0]).join(',')}`;
    const p = path(d, sol);
    const similarTo = sig.filter((s) => s.key === key && p.reduce((m, q, k) => m + Math.hypot(q[0] - s.p[k][0], q[1] - s.p[k][1]), 0) / p.length < 28).map((s) => s.n);
    if (similarTo.length) issues.push(`similar to #${similarTo.join(', #')}`);
    sig.push({ n: l.n, key, p });
    out.push({
      n: l.n, id: l.id, name: l.name[1], boss: l.boss, score: a.score, actions: sol.length, mechanics: a.mechanics,
      win: fin(a.tightestWin), three: fin(a.tightest3), winMs: Number.isFinite(a.tightestWin) ? ms(a.tightestWin) : null,
      threeMs: Number.isFinite(a.tightest3) ? ms(a.tightest3) : null, orderTrap: a.orderTrap, naiveFails: a.naiveFails,
      decoys: a.decoys, shortcut: sc, inert: ine, reaction, similarTo, think, issues, notes, verdict: issues.length ? 'review' : 'keep',
    });
  }
  return out;
}

/** P1/P2 defects of a row, recomputed the same way for old and new audits (older JSON has issues and notes mixed). */
function defects(r: LevelAudit): { shortcut: boolean; floor: boolean; similar: boolean } {
  return { shortcut: !!r.shortcut, floor: r.issues.some((x) => x.includes('window')), similar: r.similarTo.length > 0 };
}

/** The whole docs/LEVEL_AUDIT.md (Arabic narrative; numbers computed from the audits). */
export function report(rows: LevelAudit[], before: LevelAudit[] | null): string {
  const count = (rs: LevelAudit[], k: 'shortcut' | 'floor' | 'similar') => rs.filter((r) => defects(r)[k]).length;
  const bad = (rs: LevelAudit[]) => rs.filter((r) => { const d = defects(r); return d.shortcut || d.floor || d.similar; }).length;
  const groups = Array.from({ length: 20 }, (_, g) => rows.slice(g * 5, g * 5 + 5));
  const mean = (g: LevelAudit[]) => g.reduce((a, r) => a + r.score, 0) / g.length;
  const changed = before ? rows.filter((r, i) => before[i] && (before[i].score !== r.score || before[i].actions !== r.actions)).map((r) => r.n) : [];
  const L: string[] = [];
  L.push('# تدقيق المراحل المئة — ORBITO v0.3', '');
  L.push('> مولَّد بـ `node tools/level-audit.ts --md docs/LEVEL_AUDIT.md --before <audit-v0.2.json>` من المحاكاة الحتمية نفسها التي تشغّل اللعبة. كل رقم هنا قابل لإعادة الإنتاج. هذا تقييم آلي موضوعي؛ لم يُجرَ اختبار بشري.', '');
  L.push('## المنهج', '');
  L.push('لكل مرحلة تُفحص الأمور التالية:', '');
  L.push('- **الاختصار (P1):** هل يكفي فعل واحد، أو الحل المرجعي ناقص فعلًا (مع إزاحة الأفعال التالية ±60 نبضة)، للفوز بـ3★؟ إن كان كذلك فالمرحلة لا تحتاج تفكيرًا كاملًا.');
  L.push(`- **حدود العدالة الزمنية (P1):** أضيق نافذة فوز ≥ ${FLOOR.regular.win} نبضة (${ms(FLOOR.regular.win)} ms) وأضيق نافذة 3★ ≥ ${FLOOR.regular.three} نبضة (${ms(FLOOR.regular.three)} ms) للمراحل العادية؛ ${FLOOR.boss.win}/${FLOOR.boss.three} نبضة (${ms(FLOOR.boss.win)}/${ms(FLOOR.boss.three)} ms) لمراحل التحدي. منذ الدفعة 1 تُطبَّق اللمسات على نبضتها الحقيقية بأي معدل إطارات (\`npm run latency\`).`);
  L.push('- **التشابه (P2):** الآليات نفسها، وتسلسل الأفعال نفسه، ومسار الكرة متقارب (متوسط < 28 وحدة).');
  L.push('- **عناصر زخرفية (ملاحظة):** عنصر لا يغيّر حذفُه نتيجةَ أي تشغيل ولا أي نافذة توقيت. يبقى إن كان جزءًا من هوية القطاع، ويُسجَّل للمراجعة التصميمية.');
  L.push('- **بداية متحركة (ملاحظة):** أول فعل موقوت يغلق قبل 0.6 ث. عولجت بفترة قراءة 1.2 ث قبل بدء الساعة يتخطاها اللمس، دون تسهيل المرحلة.');
  L.push('- **الصعوبة والتفكير:** مقياس `analysis.ts` (الدقة الزمنية + الأفعال + الآليات + فخ الترتيب + فشل الحركة البديهية + الطُعوم)، ودرجة تفكير منفصلة.', '');
  L.push('## قبل / بعد', '');
  L.push('| المقياس | v0.2 (قبل) | v0.3 (بعد) |', '|---|---|---|');
  if (before) {
    L.push(`| مراحل بها اختصار | ${count(before, 'shortcut')} | ${count(rows, 'shortcut')} |`);
    L.push(`| مراحل تحت حدود العدالة الزمنية | ${count(before, 'floor')} | ${count(rows, 'floor')} |`);
    L.push(`| مراحل شبيهة بمرحلة سابقة | ${count(before, 'similar')} | ${count(rows, 'similar')} |`);
    L.push(`| مراحل بعيب P1/P2 | ${bad(before)} | ${bad(rows)} |`);
    L.push(`| أصعب مرحلة | #${before.reduce((a, r) => (r.score > a.score ? r : a)).n} | #${rows.reduce((a, r) => (r.score > a.score ? r : a)).n} |`);
    L.push(`| صعوبة المرحلة 100 | ${before[99].score.toFixed(2)} | ${rows[99].score.toFixed(2)} |`);
  }
  L.push('', `**المراحل المعاد تصميمها (${changed.length}):** ${changed.map((n) => `#${n}`).join('، ') || '—'}. كل مرحلة أُعيد بناؤها حافظت على اسمها ومعرّفها وقطاعها وآليته الأساسية، وزاد رقم مراجعتها \`rev\`. سجلات اللاعب القديمة تحتفظ بالنجوم، ولا يمنع زمنُها القديم رقمًا قياسيًا جديدًا. مراحل GDD الأصلية العشر (O01–O10) لم تُمس.`, '');
  L.push('## منحنى الصعوبة (متوسط كل مجموعة من 5؛ الخامسة مرحلة تحدٍّ)', '');
  L.push('| المجموعة | المراحل | المتوسط | التحدي | أصعب أخواته |', '|---|---|---|---|---|');
  groups.forEach((g, i) => L.push(`| ${i + 1} | ${g[0].n}–${g[4].n} | ${mean(g).toFixed(2)} | ${g[4].score.toFixed(2)} | ${Math.max(...g.slice(0, 4).map((r) => r.score)).toFixed(2)} |`));
  L.push('', 'القواعد التي يتحقق منها `patch.ts --apply` والاختبارات: كل متوسط أعلى من الذي قبله؛ كل تحدٍّ ≥ 1.25× أصعب أخواته وأعلى منه بنقطة على الأقل؛ المرحلة 100 أصعب مرحلة في اللعبة وتستعمل كل الآليات.', '');
  L.push('## تقييم كل مرحلة', '', table(rows));
  return L.join('\n') + '\n';
}

/** Per-level table for docs/LEVEL_AUDIT.md (generated; the narrative lives in that file). */
export function table(rows: LevelAudit[]): string {
  const tier = (n: number) => (n <= 10 ? 'تعليمي' : n <= 30 ? 'سهل' : n <= 50 ? 'متوسط' : n <= 70 ? 'صعب' : n <= 90 ? 'صعب جداً' : 'نخبة');
  const lines = [
    '| # | id | التصنيف | الصعوبة | التفكير | أفعال | نافذة الفوز (ms) | نافذة 3★ (ms) | الآليات | الحكم | ملاحظات |',
    '|---|---|---|---|---|---|---|---|---|---|---|',
  ];
  for (const r of rows) {
    lines.push(`| ${r.n}${r.boss ? ' ★' : ''} | ${r.id} | ${tier(r.n)} | ${r.score.toFixed(2)} | ${r.think.toFixed(1)} | ${r.actions} | ${r.winMs ?? '—'} | ${r.threeMs ?? '—'} | ${r.mechanics.join(', ') || '—'} | ${r.verdict === 'keep' ? 'سليم' : 'مراجعة'} | ${[...r.issues, ...r.notes].join('; ') || '—'} |`);
  }
  return lines.join('\n') + '\n';
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const t0 = Date.now();
  const rows = auditAll();
  const jsonAt = process.argv.indexOf('--json');
  if (jsonAt > 0) writeFileSync(process.argv[jsonAt + 1], JSON.stringify(rows, null, 1));
  for (const r of rows) console.log(`${String(r.n).padStart(3)} ${r.id.padEnd(5)} ${r.boss ? 'B' : ' '} s=${r.score.toFixed(1).padStart(5)} th=${r.think.toFixed(1).padStart(5)} w=${r.win ?? '-'} 3=${r.three ?? '-'} ${r.issues.join(' ; ')}`);
  const mdAt = process.argv.indexOf('--md');
  const bAt = process.argv.indexOf('--before');
  const before = bAt > 0 ? (JSON.parse(readFileSync(process.argv[bAt + 1], 'utf8')) as LevelAudit[]) : null;
  if (mdAt > 0) writeFileSync(process.argv[mdAt + 1], report(rows, before));
  console.log(`review: ${rows.filter((r) => r.verdict === 'review').length}/100  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
}
