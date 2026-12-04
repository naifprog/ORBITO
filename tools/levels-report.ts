/**
 * Writes docs/LEVELS.md from the campaign catalog: every level with its sector, mechanics,
 * measured difficulty, timing windows and challenge markers. `npm run levels:report`
 */
import { writeFileSync } from 'node:fs';
import { LEVELS, SECTORS, SECTOR_SIZE } from '../src/levels/campaign.ts';

const fmt = (n: number | null) => (n === null ? '—' : String(n));
const MECH_AR: Record<string, string> = {
  rope: 'حبل', 'multi-rope': 'حبلان+', 'triple-rope': '3 حبال', swing: 'تأرجح', fan: 'مروحة', switch: 'مروحة بمفتاح',
  bounce: 'منصة ارتداد', crystal: 'بلّور', bubble: 'فقاعة', portal: 'بوابة', hazard: 'أشواك', mine: 'لغم طافٍ',
};
const out: string[] = [];
out.push('# مراحل أوربيتو المئة — Orbito: all 100 levels', '');
out.push('> مولَّد تلقائيًا من `src/levels/catalog.ts` بواسطة `npm run levels:report`. لا تعدّله يدويًا.', '');
out.push('**الصعوبة** = مقياس موضوعي (`src/levels/analysis.ts`): دقة التوقيت المطلوبة (log2(96/عرض نافذة 3★) لكل فعل موقوت) + 0.6×عدد الأفعال + 0.4×عدد الآليات + 1 لفخ الترتيب + 0.8 إذا فشلت الحركة البديهية + 0.5×عناصر خادعة.', '');
out.push('**نافذة الفوز / 3★** = أضيق نافذة توقيت (بالنبضات، 120 نبضة/ث) يمكن فيها تنفيذ الفعل الموقوت والفوز / والفوز بثلاث نجوم. «—» = لا يوجد فعل يحتاج توقيتًا.', '');
for (const sec of SECTORS) {
  const ls = LEVELS.slice(sec.index * SECTOR_SIZE, (sec.index + 1) * SECTOR_SIZE);
  out.push(`## القطاع ${sec.index + 1}: ${sec.name[0]} — ${sec.name[1]} (المراحل ${sec.index * SECTOR_SIZE + 1}–${(sec.index + 1) * SECTOR_SIZE})`, '');
  out.push('| # | المعرّف | الاسم | Name | الصعوبة | الآليات | الأفعال | نافذة الفوز / 3★ | ملاحظات |', '|---|---|---|---|---|---|---|---|---|');
  for (const l of ls) {
    const d = l.difficulty;
    const notes = [l.boss ? '🔥 **مرحلة التحدي**' : '', l.intro ? `تقدّم: ${l.intro}` : '', d.orderTrap ? 'الترتيب مهم' : '', d.naiveFails ? 'الحركة البديهية تفشل' : '', d.decoys ? `${d.decoys} خادع` : '', /^O\d\d$/.test(l.id) ? 'أصلية (GDD)' : ''].filter(Boolean).join('، ');
    out.push(`| ${l.n} | ${l.id} | ${l.name[0]} | ${l.name[1]} | ${l.boss ? '**' : ''}${d.score.toFixed(2)}${l.boss ? '**' : ''} | ${d.mechanics.map((m) => MECH_AR[m] ?? m).join('، ')} | ${l.solution.length} | ${fmt(d.tightestWin)} / ${fmt(d.tightest3)} | ${notes} |`);
  }
  out.push('');
}
out.push('## ملخص المجموعات (كل 5 مراحل)', '', '| المجموعة | المراحل | متوسط الصعوبة | أعلى مرحلة عادية | مرحلة التحدي | الفارق |', '|---|---|---|---|---|---|');
for (let g = 0; g < LEVELS.length / 5; g++) {
  const gr = LEVELS.slice(g * 5, g * 5 + 5);
  const mean = gr.reduce((s, l) => s + l.difficulty.score, 0) / 5;
  const others = Math.max(...gr.slice(0, 4).map((l) => l.difficulty.score));
  const boss = gr[4];
  out.push(`| ${g + 1} | ${g * 5 + 1}–${g * 5 + 5} | ${mean.toFixed(2)} | ${others.toFixed(2)} | ${boss.n} ${boss.name[0]} (${boss.difficulty.score.toFixed(2)}) | ×${(boss.difficulty.score / others).toFixed(2)} (+${(boss.difficulty.score - others).toFixed(2)}) |`);
}
writeFileSync('docs/LEVELS.md', out.join('\n') + '\n');
console.log('wrote docs/LEVELS.md');
