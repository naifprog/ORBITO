# تدقيق المراحل المئة — ORBITO v0.3

> مولَّد بـ `node tools/level-audit.ts --md docs/LEVEL_AUDIT.md --before <audit-v0.2.json>` من المحاكاة الحتمية نفسها التي تشغّل اللعبة. كل رقم هنا قابل لإعادة الإنتاج. هذا تقييم آلي موضوعي؛ لم يُجرَ اختبار بشري.

## المنهج

لكل مرحلة تُفحص الأمور التالية:

- **الاختصار (P1):** هل يكفي فعل واحد، أو الحل المرجعي ناقص فعلًا (مع إزاحة الأفعال التالية ±60 نبضة)، للفوز بـ3★؟ إن كان كذلك فالمرحلة لا تحتاج تفكيرًا كاملًا.
- **حدود العدالة الزمنية (P1):** أضيق نافذة فوز ≥ 16 نبضة (133 ms) وأضيق نافذة 3★ ≥ 12 نبضة (100 ms) للمراحل العادية؛ 13/10 نبضة (108/83 ms) لمراحل التحدي. منذ الدفعة 1 تُطبَّق اللمسات على نبضتها الحقيقية بأي معدل إطارات (`npm run latency`).
- **التشابه (P2):** الآليات نفسها، وتسلسل الأفعال نفسه، ومسار الكرة متقارب (متوسط < 28 وحدة).
- **عناصر زخرفية (ملاحظة):** عنصر لا يغيّر حذفُه نتيجةَ أي تشغيل ولا أي نافذة توقيت. يبقى إن كان جزءًا من هوية القطاع، ويُسجَّل للمراجعة التصميمية.
- **بداية متحركة (ملاحظة):** أول فعل موقوت يغلق قبل 0.6 ث. عولجت بفترة قراءة 1.2 ث قبل بدء الساعة يتخطاها اللمس، دون تسهيل المرحلة.
- **الصعوبة والتفكير:** مقياس `analysis.ts` (الدقة الزمنية + الأفعال + الآليات + فخ الترتيب + فشل الحركة البديهية + الطُعوم)، ودرجة تفكير منفصلة.

## قبل / بعد

| المقياس | v0.2 (قبل) | v0.3 (بعد) |
|---|---|---|
| مراحل بها اختصار | 22 | 0 |
| مراحل تحت حدود العدالة الزمنية | 2 | 0 |
| مراحل شبيهة بمرحلة سابقة | 0 | 0 |
| مراحل بعيب P1/P2 | 24 | 0 |
| أصعب مرحلة | #95 | #100 |
| صعوبة المرحلة 100 | 19.39 | 20.56 |

**المراحل المعاد تصميمها (24):** #22، #24، #25، #28، #35، #42، #61، #62، #63، #64، #66، #70، #71، #79، #82، #85، #87، #91، #92، #93، #95، #97، #99، #100. كل مرحلة أُعيد بناؤها حافظت على اسمها ومعرّفها وقطاعها وآليته الأساسية، وزاد رقم مراجعتها `rev`. سجلات اللاعب القديمة تحتفظ بالنجوم، ولا يمنع زمنُها القديم رقمًا قياسيًا جديدًا. مراحل GDD الأصلية العشر (O01–O10) لم تُمس.

## منحنى الصعوبة (متوسط كل مجموعة من 5؛ الخامسة مرحلة تحدٍّ)

| المجموعة | المراحل | المتوسط | التحدي | أصعب أخواته |
|---|---|---|---|---|
| 1 | 1–5 | 1.98 | 4.70 | 1.80 |
| 2 | 6–10 | 3.15 | 6.88 | 4.26 |
| 3 | 11–15 | 3.34 | 6.08 | 2.99 |
| 4 | 16–20 | 4.54 | 7.88 | 4.18 |
| 5 | 21–25 | 4.77 | 7.07 | 5.20 |
| 6 | 26–30 | 6.11 | 10.34 | 5.39 |
| 7 | 31–35 | 6.24 | 10.70 | 6.92 |
| 8 | 36–40 | 7.26 | 10.85 | 6.68 |
| 9 | 41–45 | 7.49 | 12.85 | 7.46 |
| 10 | 46–50 | 8.36 | 10.51 | 8.16 |
| 11 | 51–55 | 9.18 | 11.53 | 9.11 |
| 12 | 56–60 | 10.08 | 14.18 | 9.24 |
| 13 | 61–65 | 10.38 | 13.65 | 10.23 |
| 14 | 66–70 | 11.20 | 16.04 | 10.39 |
| 15 | 71–75 | 12.79 | 17.77 | 11.82 |
| 16 | 76–80 | 12.98 | 17.41 | 12.16 |
| 17 | 81–85 | 14.10 | 18.58 | 13.32 |
| 18 | 86–90 | 14.29 | 18.44 | 14.12 |
| 19 | 91–95 | 14.50 | 20.05 | 13.59 |
| 20 | 96–100 | 15.65 | 20.56 | 15.20 |

القواعد التي يتحقق منها `patch.ts --apply` والاختبارات: كل متوسط أعلى من الذي قبله؛ كل تحدٍّ ≥ 1.25× أصعب أخواته وأعلى منه بنقطة على الأقل؛ المرحلة 100 أصعب مرحلة في اللعبة وتستعمل كل الآليات.

## تقييم كل مرحلة

| # | id | التصنيف | الصعوبة | التفكير | أفعال | نافذة الفوز (ms) | نافذة 3★ (ms) | الآليات | الحكم | ملاحظات |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | O01 | تعليمي | 1.00 | 2.0 | 1 | — | — | rope | سليم | — |
| 2 | O02 | تعليمي | 1.00 | 2.0 | 1 | — | — | rope | سليم | — |
| 3 | O06 | تعليمي | 1.40 | 2.3 | 1 | — | — | fan, rope | سليم | — |
| 4 | O05 | تعليمي | 1.80 | 2.5 | 1 | — | — | bounce, fan, rope | سليم | — |
| 5 ★ | O04 | تعليمي | 4.70 | 3.8 | 1 | 142 | 142 | rope, swing | سليم | moving start (reading pause) |
| 6 | O09 | تعليمي | 1.40 | 2.3 | 1 | — | — | portal, rope | سليم | — |
| 7 | O07 | تعليمي | 1.80 | 2.5 | 1 | — | — | fan, hazard, rope | سليم | — |
| 8 | L008 | تعليمي | 1.40 | 2.3 | 1 | — | — | fan, rope | سليم | — |
| 9 | L009 | تعليمي | 4.26 | 5.8 | 2 | 383 | 383 | bubble, fan, rope | سليم | — |
| 10 ★ | O03 | تعليمي | 6.88 | 6.8 | 2 | 125 | 125 | multi-rope, rope, swing | سليم | — |
| 11 | L011 | سهل | 2.71 | 2.5 | 1 | 967 | 425 | hazard, rope, swing | سليم | moving start (reading pause); decor: hazard#0 |
| 12 | L012 | سهل | 2.26 | 2.5 | 1 | 1050 | 583 | fan, rope, swing | سليم | moving start (reading pause) |
| 13 | L013 | سهل | 2.68 | 2.5 | 1 | 433 | 433 | fan, rope, swing | سليم | moving start (reading pause) |
| 14 | L014 | سهل | 2.99 | 2.5 | 1 | 350 | 350 | portal, rope, swing | سليم | moving start (reading pause) |
| 15 ★ | O08 | سهل | 6.08 | 5.8 | 2 | 108 | 108 | bubble, fan, rope | سليم | — |
| 16 | L016 | سهل | 3.20 | 5.8 | 2 | 1100 | 1100 | bubble, fan, rope | سليم | decor: fan#0 |
| 17 | L017 | سهل | 3.58 | 2.5 | 1 | 250 | 233 | hazard, rope, swing | سليم | moving start (reading pause) |
| 18 | L018 | سهل | 3.88 | 2.8 | 1 | 250 | 250 | fan, portal, rope, swing | سليم | moving start (reading pause) |
| 19 | L019 | سهل | 4.18 | 5.0 | 2 | 533 | 533 | bounce, multi-rope, rope, swing | سليم | — |
| 20 ★ | O10 | سهل | 7.88 | 7.3 | 2 | 158 | 108 | bounce, fan, multi-rope, rope, swing | سليم | — |
| 21 | L021 | سهل | 2.16 | 4.0 | 2 | 792 | 717 | rope, switch | سليم | — |
| 22 | L022 | سهل | 5.20 | 5.8 | 2 | 858 | 200 | hazard, rope, switch | سليم | decor: hazard#0 |
| 23 | L023 | سهل | 4.88 | 6.5 | 2 | 267 | 267 | rope, switch | سليم | — |
| 24 | L024 | سهل | 4.53 | 7.5 | 3 | 542 | 483 | bubble, rope, switch | سليم | — |
| 25 ★ | L025 | سهل | 7.07 | 6.0 | 2 | 217 | 133 | bounce, rope, swing, switch | سليم | moving start (reading pause); decor: platform#0 |
| 26 | L026 | سهل | 4.80 | 5.5 | 2 | 200 | 200 | rope, switch | سليم | — |
| 27 | L027 | سهل | 4.88 | 7.8 | 3 | 500 | 500 | bubble, fan, rope, switch | سليم | — |
| 28 | L028 | سهل | 5.14 | 6.0 | 2 | 275 | 275 | bounce, fan, rope, switch | سليم | — |
| 29 | L029 | سهل | 5.39 | 5.8 | 2 | 208 | 175 | fan, rope, switch | سليم | — |
| 30 ★ | L030 | سهل | 10.34 | 9.0 | 4 | 633 | 292 | bounce, bubble, fan, rope, swing, switch | سليم | moving start (reading pause) |
| 31 | L031 | متوسط | 1.80 | 2.5 | 1 | — | — | crystal, fan, rope | سليم | decor: fan#0, platform#0 |
| 32 | L032 | متوسط | 5.59 | 4.5 | 1 | 200 | 175 | bounce, crystal, fan, rope, swing | سليم | moving start (reading pause) |
| 33 | L033 | متوسط | 6.92 | 6.3 | 2 | 283 | 275 | bubble, crystal, fan, rope, swing | سليم | moving start (reading pause) |
| 34 | L034 | متوسط | 6.20 | 6.3 | 2 | 258 | 250 | bubble, crystal, fan, rope, swing | سليم | moving start (reading pause) |
| 35 ★ | L035 | متوسط | 10.70 | 8.8 | 4 | 292 | 267 | bubble, crystal, rope, swing, switch | سليم | moving start (reading pause) |
| 36 | L036 | متوسط | 6.06 | 6.3 | 2 | 250 | 233 | bubble, crystal, fan, rope, swing | سليم | moving start (reading pause) |
| 37 | L037 | متوسط | 6.10 | 6.0 | 2 | 275 | 142 | bubble, crystal, fan, rope | سليم | — |
| 38 | L038 | متوسط | 6.63 | 6.3 | 2 | 267 | 233 | bubble, crystal, fan, rope, swing | سليم | moving start (reading pause); decor: fan#0 |
| 39 | L039 | متوسط | 6.68 | 6.3 | 2 | 292 | 292 | bubble, crystal, hazard, rope, swing | سليم | moving start (reading pause); decor: hazard#0 |
| 40 ★ | L040 | متوسط | 10.85 | 8.3 | 4 | 242 | 133 | bubble, crystal, fan, multi-rope, rope, swing, triple-rope | سليم | — |
| 41 | L041 | متوسط | 3.33 | 3.8 | 1 | 367 | 367 | mine, rope | سليم | — |
| 42 | L042 | متوسط | 7.01 | 6.3 | 2 | 308 | 258 | bubble, fan, mine, rope, swing | سليم | moving start (reading pause) |
| 43 | L043 | متوسط | 6.82 | 6.0 | 2 | 275 | 150 | bubble, fan, mine, rope | سليم | decor: hazard#1 |
| 44 | L044 | متوسط | 7.46 | 6.5 | 2 | 283 | 242 | bubble, crystal, fan, mine, rope, swing | سليم | moving start (reading pause) |
| 45 ★ | L045 | متوسط | 12.85 | 10.3 | 4 | 167 | 158 | bubble, crystal, fan, mine, multi-rope, rope, swing | سليم | decor: hazard#1 |
| 46 | L046 | متوسط | 7.55 | 6.5 | 2 | 342 | 233 | bubble, fan, mine, portal, rope, swing | سليم | moving start (reading pause); decor: fan#0 |
| 47 | L047 | متوسط | 7.47 | 6.0 | 2 | 175 | 175 | bubble, fan, mine, rope | سليم | decor: fan#0 |
| 48 | L048 | متوسط | 8.16 | 6.0 | 2 | 192 | 142 | bubble, fan, mine, rope | سليم | decor: fan#0 |
| 49 | L049 | متوسط | 8.11 | 6.8 | 3 | 233 | 192 | bubble, mine, rope, swing | سليم | moving start (reading pause) |
| 50 ★ | L050 | متوسط | 10.51 | 6.8 | 3 | 183 | 183 | bubble, fan, mine, rope | سليم | decor: fan#0, hazard#0 |
| 51 | L051 | صعب | 7.98 | 7.5 | 2 | 175 | 133 | fan, hazard, multi-rope, portal, rope, swing | سليم | decor: portal#0, portal#1, hazard#0 |
| 52 | L052 | صعب | 8.67 | 7.5 | 3 | 625 | 242 | bubble, fan, hazard, multi-rope, portal, rope, swing | سليم | decor: fan#0, portal#0, hazard#0 |
| 53 | L053 | صعب | 8.61 | 9.3 | 3 | 292 | 292 | bubble, hazard, multi-rope, portal, rope, swing | سليم | decor: hazard#0 |
| 54 | L054 | صعب | 9.11 | 9.5 | 3 | 300 | 300 | bubble, fan, hazard, multi-rope, portal, rope, swing | سليم | decor: fan#0 |
| 55 ★ | L055 | صعب | 11.53 | 10.3 | 4 | 167 | 167 | bubble, fan, hazard, multi-rope, portal, rope, swing | سليم | — |
| 56 | L056 | صعب | 8.94 | 9.3 | 3 | 367 | 133 | bubble, hazard, multi-rope, portal, rope, swing | سليم | decor: hazard#0 |
| 57 | L057 | صعب | 9.02 | 9.3 | 3 | 183 | 167 | bubble, fan, multi-rope, portal, rope, swing | سليم | — |
| 58 | L058 | صعب | 9.00 | 9.0 | 3 | 192 | 192 | bubble, multi-rope, portal, rope, swing | سليم | — |
| 59 | L059 | صعب | 9.24 | 9.3 | 3 | 208 | 208 | bubble, hazard, multi-rope, portal, rope, swing | سليم | decor: hazard#0 |
| 60 ★ | L060 | صعب | 14.18 | 10.3 | 4 | 175 | 108 | bubble, fan, hazard, multi-rope, portal, rope, swing | سليم | decor: fan#0, portal#0 |
| 61 | L061 | صعب | 8.90 | 9.0 | 4 | 167 | 108 | bubble, fan, mine, rope, swing, switch | سليم | moving start (reading pause) |
| 62 | L062 | صعب | 9.82 | 9.5 | 3 | 250 | 225 | fan, hazard, mine, multi-rope, rope, swing, switch | سليم | decor: hazard#0, hazard#3 |
| 63 | L063 | صعب | 9.31 | 8.5 | 4 | 167 | 108 | bounce, fan, mine, multi-rope, rope, swing, switch, triple-rope | سليم | decor: platform#0, hazard#0 |
| 64 | L064 | صعب | 10.23 | 8.5 | 4 | 208 | 167 | bubble, rope, swing, switch | سليم | moving start (reading pause) |
| 65 ★ | L065 | صعب | 13.65 | 11.5 | 4 | 242 | 242 | bounce, bubble, hazard, mine, multi-rope, rope, swing, switch | سليم | decor: platform#0, hazard#0 |
| 66 | L066 | صعب | 10.02 | 9.5 | 3 | 208 | 133 | bounce, hazard, mine, multi-rope, rope, swing, switch | سليم | decor: platform#0, hazard#1 |
| 67 | L067 | صعب | 10.39 | 10.3 | 5 | 392 | 333 | bounce, bubble, fan, multi-rope, rope, swing, switch, triple-rope | سليم | — |
| 68 | L068 | صعب | 9.21 | 11.3 | 4 | 383 | 383 | bounce, bubble, hazard, multi-rope, rope, swing, switch | سليم | decor: platform#0, hazard#1 |
| 69 | L069 | صعب | 10.33 | 8.8 | 4 | 208 | 208 | bounce, fan, hazard, mine, multi-rope, rope, swing, switch, triple-rope | سليم | decor: platform#0, hazard#2 |
| 70 ★ | L070 | صعب | 16.04 | 11.3 | 4 | 275 | 117 | bounce, bubble, mine, multi-rope, rope, swing, switch | سليم | decor: platform#0 |
| 71 | L071 | صعب جداً | 11.82 | 10.0 | 4 | 150 | 142 | bubble, crystal, fan, multi-rope, rope, swing | سليم | decor: platform#0 |
| 72 | L072 | صعب جداً | 11.20 | 9.8 | 4 | 417 | 133 | bubble, crystal, multi-rope, rope, swing | سليم | — |
| 73 | L073 | صعب جداً | 11.51 | 10.5 | 4 | 258 | 233 | bubble, crystal, fan, hazard, multi-rope, portal, rope, swing | سليم | decor: fan#0, platform#0 |
| 74 | L074 | صعب جداً | 11.66 | 10.0 | 4 | 183 | 108 | bubble, crystal, hazard, multi-rope, rope, swing | سليم | — |
| 75 ★ | L075 | صعب جداً | 17.77 | 9.3 | 5 | 125 | 125 | bubble, fan, mine, multi-rope, portal, rope, swing, triple-rope | سليم | decor: fan#0 |
| 76 | L076 | صعب جداً | 11.47 | 10.0 | 4 | 175 | 175 | bubble, hazard, multi-rope, portal, rope, swing | سليم | — |
| 77 | L077 | صعب جداً | 12.16 | 9.5 | 3 | 175 | 175 | bubble, hazard, mine, multi-rope, portal, rope, swing | سليم | — |
| 78 | L078 | صعب جداً | 11.92 | 9.5 | 3 | 175 | 158 | bubble, hazard, mine, multi-rope, portal, rope, swing | سليم | — |
| 79 | L079 | صعب جداً | 11.95 | 9.5 | 3 | 217 | 217 | bubble, hazard, mine, multi-rope, portal, rope, swing | سليم | — |
| 80 ★ | L080 | صعب جداً | 17.41 | 11.3 | 6 | 250 | 125 | bubble, crystal, fan, multi-rope, portal, rope, swing, switch, triple-rope | سليم | — |
| 81 | L081 | صعب جداً | 12.67 | 8.0 | 3 | 133 | 133 | bounce, bubble, fan, hazard, mine, multi-rope, portal, rope, swing | سليم | decor: platform#0 |
| 82 | L082 | صعب جداً | 13.07 | 11.8 | 4 | 183 | 183 | bubble, fan, hazard, mine, multi-rope, portal, rope, swing, switch | سليم | — |
| 83 | L083 | صعب جداً | 12.85 | 11.5 | 4 | 250 | 217 | bubble, hazard, mine, multi-rope, portal, rope, swing, switch | سليم | decor: hazard#0, hazard#1 |
| 84 | L084 | صعب جداً | 13.32 | 9.0 | 4 | 192 | 175 | bubble, crystal, fan, hazard, mine, multi-rope, portal, rope, swing, triple-rope | سليم | decor: fan#0, hazard#1 |
| 85 ★ | L085 | صعب جداً | 18.58 | 10.8 | 4 | 150 | 100 | bounce, bubble, crystal, fan, mine, multi-rope, portal, rope, swing | سليم | decor: platform#0, platform#1, portal#0 |
| 86 | L086 | صعب جداً | 12.36 | 8.5 | 4 | 183 | 158 | hazard, mine, multi-rope, portal, rope, swing, switch, triple-rope | سليم | decor: hazard#1 |
| 87 | L087 | صعب جداً | 14.12 | 8.5 | 4 | 167 | 117 | crystal, fan, mine, multi-rope, rope, swing, switch, triple-rope | سليم | decor: hazard#1 |
| 88 | L088 | صعب جداً | 13.03 | 8.5 | 4 | 233 | 233 | bubble, fan, mine, multi-rope, portal, rope, swing, triple-rope | سليم | decor: hazard#0 |
| 89 | L089 | صعب جداً | 13.51 | 8.5 | 4 | 150 | 117 | bubble, crystal, mine, multi-rope, portal, rope, swing, triple-rope | سليم | decor: platform#0 |
| 90 ★ | L090 | صعب جداً | 18.44 | 9.8 | 5 | 158 | 158 | bounce, bubble, fan, hazard, mine, multi-rope, portal, rope, swing, triple-rope | سليم | decor: platform#0, hazard#2 |
| 91 | L091 | نخبة | 12.11 | 9.5 | 3 | 133 | 108 | bounce, crystal, mine, multi-rope, rope, swing, switch | سليم | decor: platform#0 |
| 92 | L092 | نخبة | 13.45 | 9.8 | 3 | 175 | 167 | bubble, crystal, hazard, mine, multi-rope, portal, rope, swing | سليم | decor: platform#0, hazard#1 |
| 93 | L093 | نخبة | 13.30 | 9.5 | 3 | 133 | 133 | bubble, crystal, mine, multi-rope, portal, rope, swing | سليم | — |
| 94 | L094 | نخبة | 13.59 | 8.8 | 4 | 217 | 217 | bubble, crystal, fan, mine, multi-rope, portal, rope, swing, triple-rope | سليم | decor: fan#0, platform#0 |
| 95 ★ | L095 | نخبة | 20.05 | 12.8 | 5 | 133 | 108 | bubble, crystal, fan, hazard, mine, multi-rope, portal, rope, swing, switch | سليم | — |
| 96 | L096 | نخبة | 14.21 | 9.0 | 4 | 158 | 125 | bubble, crystal, fan, hazard, mine, multi-rope, portal, rope, swing, triple-rope | سليم | decor: fan#0, platform#0, hazard#1 |
| 97 | L097 | نخبة | 13.65 | 7.3 | 3 | 158 | 108 | bubble, hazard, mine, portal, rope, swing | سليم | moving start (reading pause); decor: hazard#1, hazard#2 |
| 98 | L098 | نخبة | 14.63 | 10.0 | 4 | 258 | 125 | bubble, crystal, fan, multi-rope, rope, swing | سليم | decor: platform#1, platform#2 |
| 99 | L099 | نخبة | 15.20 | 12.0 | 5 | 167 | 167 | bubble, fan, multi-rope, portal, rope, swing, switch | سليم | — |
| 100 ★ | L100 | نخبة | 20.56 | 11.8 | 6 | 242 | 92 | bubble, crystal, fan, hazard, mine, multi-rope, portal, rope, swing, switch, triple-rope | سليم | decor: hazard#1 |

