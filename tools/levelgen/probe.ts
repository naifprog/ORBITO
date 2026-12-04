/** Design helper: print the trajectory of a spec's plan (with auto devices). `node tools/levelgen/probe.ts <id> [every]` */
import { SPECS } from './specs.ts';
import { planOf, trace, withAuto } from './lib.ts';
const spec = SPECS.find((s) => s.id === process.argv[2])!;
const every = Number(process.argv[3] ?? 10);
const data = withAuto(spec);
const plan = planOf(spec);
const tr = trace(data, plan);
console.log('PLAN', JSON.stringify(plan));
console.log(tr.path.map((p, t) => (t % every === 0 || p.ev ? `${t}:(${p.x.toFixed(0)},${p.y.toFixed(0)})${p.mode[0]}${p.ev ? '!' + p.ev : ''}` : '')).filter(Boolean).join(' '));
console.log('END', tr.end, tr.reason, JSON.stringify({ portals: data.portals, bubbles: data.bubbles, platforms: data.platforms, hazards: data.hazards }));
