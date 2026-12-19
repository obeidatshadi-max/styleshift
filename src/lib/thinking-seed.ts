/**
 * Seed bank for "شلون تفكّر؟ · بنك الأسئلة الذكية" (public/thinking.html).
 *
 * The nine skills are Richard Paul and Linda Elder's intellectual standards, from
 * "The Miniature Guide to Critical Thinking Concepts and Tools" (Foundation for Critical
 * Thinking). The Iraqi Arabic wording is training material written for StyleShift:
 *  - W1-W5: the reconstructed and expanded worksheet/PDF set. Some wording is inferred or newly drafted.
 *  - P1-P3: the original practice set.
 * None of it is a real recording, a verified quotation or a field observation.
 *
 * Every row starts as 'pending' and must be approved by a trainer before participants see it.
 * Seeding never overwrites a row that already exists (see seedInsertSql and the trainer 'seed'
 * action), so trainer edits survive a re-seed. Text is stored exactly as written here.
 */

export const SEED_VERSION = 1

export const SKILLS = [
  'clarity', 'accuracy', 'precision', 'relevance', 'depth', 'breadth', 'logic', 'significance', 'fairness',
] as const
export type Skill = (typeof SKILLS)[number]

/** Shown to trainers only. Participants never see skill names. */
export const SKILL_TITLES: Record<Skill, { num: string; en: string; ar: string; tag: string }> = {
  clarity: { num: '01', en: 'Clarity', ar: 'الوضوح', tag: 'خلّ نفهم أكثر' },
  accuracy: { num: '02', en: 'Accuracy', ar: 'صحة المعلومة', tag: 'خلّ نتأكد' },
  precision: { num: '03', en: 'Precision', ar: 'التحديد والدقة', tag: 'خلّ نحدد بالضبط' },
  relevance: { num: '04', en: 'Relevance', ar: 'الصلة بالموضوع', tag: 'شنو علاقة الموضوع؟' },
  depth: { num: '05', en: 'Depth', ar: 'التعمّق', tag: 'شنو ورا الموضوع؟' },
  breadth: { num: '06', en: 'Breadth', ar: 'توسيع زاوية النظر', tag: 'خلّ نشوفها من زاوية ثانية' },
  logic: { num: '07', en: 'Logic', ar: 'الترابط المنطقي', tag: 'خلّ نربط الأمور' },
  significance: { num: '08', en: 'Significance', ar: 'الأهمية والأولوية', tag: 'شنو الأهم؟' },
  fairness: { num: '09', en: 'Fairness', ar: 'الإنصاف والموضوعية', tag: 'خلّ نكون منصفين' },
}

export type ItemKind =
  | 'situation' | 'guided' | 'worksheet' | 'practice' | 'alternate'
  | 'extra_scenario' | 'feedback_example' | 'context' | 'base_situation' | 'register'

export type SourceGroup =
  | 'situations' | 'worksheet_set' | 'practice_set' | 'intro_table' | 'extra_scenario'
  | 'trainer_feedback' | 'd_context_bank' | 'registers'

export interface SeedItem {
  /** Stable id: skill number + code (01-W1), or a bank code (D1, R3, X-1). Never reused. */
  id: string
  skill: Skill | null
  code: string
  kind: ItemKind
  source_group: SourceGroup
  /** The skill the item was written to practise (null for contexts that pair with every skill). */
  intended_skill: Skill | null
  text_ar: string
  /** A feminine-address variant ("دكتورة"), AI-drafted (Claude) for StyleShift; flagged ai_drafted_feminine, needs native review. */
  text_ar_f?: string
  /** Trainer-only notes and answers. Never sent to participants. */
  meta?: Record<string, string>
  trainer_only?: boolean
  /** Near duplicates and equivalent records, kept as separate linked rows. */
  linked_to?: string[]
  /** Review flags from the source review guidance. */
  flags?: string[]
  /** A suggested revision, kept apart from the source wording. */
  suggested_revision?: string
  source_note: string
}

const WORKSHEET_NOTE = 'Reconstructed and expanded worksheet/PDF set; some wording inferred or newly drafted.'
const PRACTICE_NOTE = 'Original practice set.'
const SITUATION_NOTE = 'Fictional training situation.'

/** Per skill: S (situation), H (optional guided question), W1-W5, P1-P3, in source order. */
const SKILL_ROWS: Record<Skill, { S: string; H: string; W: string[]; P: string[] }> = {
  clarity: {
    S: 'بصراحة علاجكم مو مثل ما توقعت.',
    H: 'شنو السؤال اللي تسأله حتى تفهم قصده أكثر؟',
    W: [
      'دكتور، ممكن توضحلي فكرتك أكثر؟',
      'دكتور، للزحمة عليك، تكدر تنطيني مثال؟',
      'دكتور، حاب أسمع وأتعلم من حضرتك أكثر بخصوص هذا الموضوع.',
      'دكتور، إذا ما تصير زحمة عليك، تنطيني فد كيس معين على هذا التأثير اللي حضرتك حجيت بيه؟',
      'دكتور، بس العفو، مو كلش فهمت عليك، ممكن توضحلي أكثر؟',
    ],
    P: [
      'دكتور، ممكن توضحلي أكثر شنو تقصد؟',
      'دكتور، ممكن تنطيني مثال حتى أفهم عليك أكثر؟',
      'من تكول العلاج ما ناسب المريض، شنو اللي صار وياه؟',
    ],
  },
  accuracy: {
    S: 'سمعت إنو هذا العلاج يسبب مشاكل أكثر من البدائل.',
    H: 'شلون تتأكد من المعلومة بدون ما تحسس الدكتور إنك تشكك بكلامه؟',
    W: [
      'دكتور، حسب خبرتك شلون نكدر نتأكد من هاي المعلومة؟',
      'دكتور، حضرتك جربت هذا الشي على الـPatient؟',
      'دكتور، هل هذا الشي موجود بالـStudy لو تجربة شخصية؟',
      'دكتور، ممكن نشوف المصدر حتى نستفاد من عنده؟',
      'دكتور، شلون نكدر نتابع الـResult ونتأكد منه؟',
    ],
    P: [
      'دكتور، شلون نكدر نتأكد من هالمعلومة؟',
      'ممكن أعرف حضرتك على شنو اعتمدت بهالاستنتاج؟',
      'دكتور، أكو دراسة أو تجربة معينة خلتك توصل لهالرأي؟',
    ],
  },
  precision: {
    S: 'هواية مرضى ما استفادوا من العلاج.',
    H: 'شلون تعرف شنو يقصد بكلمة هواية؟',
    W: [
      'دكتور، تكدر تنطيني تفاصيل أكثر؟',
      'دكتور، حتى نكون أدق، شنو تحديداً اللي تقصده؟',
      'دكتور، نحچي عن كيس معين لو عن أكثر من حالة بالعيادة؟',
      'دكتور، إذا تسمحلي، شكد تقريباً كانت نسبة التحسن؟',
      'دكتور، شنو الـParameter اللي حضرتك اعتمدت عليه؟',
    ],
    P: [
      'دكتور، ممكن تحددلي أكثر شنو اللي لاحظته؟',
      'تقريباً شكد عدد المرضى اللي صارت وياهم هالحالة؟',
      'من تكول التحسن كان قليل، شكد تقريباً تقصد؟',
    ],
  },
  relevance: {
    S: 'الدكتور يترك موضوع فعالية العلاج ويبدي يحچي عن تجربة قديمة ويا الشركة.',
    H: 'شلون ترجع للنقطة الأساسية وتحافظ على احترامك لتجربة الدكتور؟',
    W: [
      'دكتور، شلون ممكن يساعدنا هذا حسب خبرتك؟',
      'دكتور، إذا نريد نحچي بما يتعلق تحديداً بهذا الكيس، شنو رأيك؟',
      'حاب أسمع من حضرتك شلون ممكن نحل هاي المشكلة.',
      'دكتور، شلون نكدر نربط هاي المعلومة بالحالة اللي نحچي عنها؟',
      'برأيك دكتور، شكد هاي النقطة تأثر على قرار اختيار العلاج؟',
    ],
    P: [
      'دكتور، شلون هالشي يأثر على اختيارك للعلاج؟',
      'برأيك شنو علاقة هالنقطة بحالة المريض؟',
      'هاي المعلومة شلون ممكن تساعدنا بهالحالة؟',
    ],
  },
  depth: {
    S: 'المريض ما يلتزم بالعلاج.',
    H: 'شلون تستكشف الأسباب اللي ممكن تكون ورا عدم الالتزام؟',
    W: [
      'دكتور، حاب أسمع من حضرتك شنو العوامل أو المشكلات والمعوقات؟',
      'دكتور، شنو العوامل اللي خلت هذا الـFeedback يصير؟',
      'دكتور، إحنا غايتنا نستفاد من الـProduct، برأيك شنو حل هاي المشكلة؟',
      'دكتور، شنو اللي يخلي التعامل ويا هاي الحالة صعب؟',
      'برأيك أكو عوامل ثانية ممكن إحنا ما منتبهين إلها؟',
    ],
    P: [
      'دكتور، برأيك شنو السبب الأساسي ورا هالمشكلة؟',
      'شنو العوامل الثانية اللي ممكن تأثر على النتيجة؟',
      'أكو شي ثاني ممكن يكون مخلي المشكلة تستمر؟',
    ],
  },
  breadth: {
    S: 'الدكتور مقتنع إنو السعر هو السبب الوحيد لعدم التزام المريض.',
    H: 'شلون تفتح مجال لاحتمالات ثانية بدون ما تفرض رأيك عليه؟',
    W: [
      'صح كلامك دكتور، بس نكدر نشوف الفكرة من زاوية أخرى؟',
      'دكتور، ممكن نختلف بنقطة معينة ونحاول نقرّب وجهات النظر؟',
      'دكتور، إذا تسمحلي، خلّ نشوف الموضوع من باب ثاني.',
      'دكتور، شنو رأيك إذا ناخذ بنظر الاعتبار وجهة نظر المريض؟',
      'أكو احتمال ثاني ممكن يفسر النتيجة اللي شفناها؟',
    ],
    P: [
      'دكتور، إذا نشوف الموضوع من ناحية المريض، شنو راح يختلف؟',
      'أكو احتمال ثاني ممكن يفسر اللي صار؟',
      'إذا نغيّر طريقة نظرنا للموضوع، شنو الخيارات الثانية اللي عدنا؟',
    ],
  },
  logic: {
    S: 'الدكتور جرّب العلاج بحالتين وما شاف النتيجة اللي توقعها، وقرر إنو العلاج ما يفيد بشكل عام.',
    H: 'شلون تناقش هالاستنتاج بطريقة مهنية ومحترمة؟',
    W: [
      'دكتور، هل اللي حچينا بيه ينطبق على الكيسات اللي تواجهها بالعيادة؟',
      'دكتور، شلون نكدر نربط المعلومة الأولى بالنتيجة الأخيرة؟',
      'دكتور، إذا أمكن تزودنا بالـStudy حتى نستفاد منها ونناقشها ويا الـTeam.',
      'دكتور، حسب المعطيات اللي عدنا، هل نكدر نوصل لهذا الاستنتاج؟',
      'دكتور، برأيك النتائج تدعم هذا الرأي بشكل كافي؟',
    ],
    P: [
      'دكتور، من خلال اللي شفناه، شنو الاستنتاج اللي ممكن نوصل إله؟',
      'شلون نكدر نربط هالملاحظة بالنتيجة؟',
      'برأيك هالحالات تكفي حتى نعمم النتيجة؟',
    ],
  },
  significance: {
    S: 'الدكتور يذكر السعر والفعالية والتحمّل وسهولة الاستخدام وتوفر العلاج.',
    H: 'شلون تعرف أي عامل إله الأولوية عند الدكتور؟',
    W: [
      'دكتور، ممكن أفهم شنو جوهر المشكلة؟',
      'دكتور، هل تشوف هاي المشكلة هي الأكبر مقارنة بالفائدة من منتجنا؟',
      'دكتور، شنو أكثر Objection يواجه حضرتك؟',
      'دكتور، من بين كل هاي النقاط شنو الأكثر تأثيراً على قرارك؟',
      'إذا نريد نركز على شغلة وحدة، شنو تكون برأيك؟',
    ],
    P: [
      'دكتور، من بين كل هالأمور شنو أكثر شي يهمك؟',
      'إذا نركز على نقطة وحدة، شنو تحب تكون؟',
      'شنو العامل اللي فعلاً يغيّر قرارك باختيار العلاج؟',
    ],
  },
  fairness: {
    S: 'الدكتور يفضّل منتج منافس، والمندوب مقتنع إنو منتجه هو الأفضل.',
    H: 'شلون تناقش الموضوع بإنصاف وتعترف بمميزات المنتج المنافس إذا كانت موجودة؟',
    W: [
      'دكتور، أتمنى نكون تطرقنا لكل الآراء بخصوص هذا الموضوع.',
      'دكتور، إذا نريد نقارن بصورة منصفة، شنو المعايير اللي نعتمد عليها؟',
      'دكتور، أكيد كل علاج إله نقاط قوة ونقاط ضعف، شنو رأيك نقارنها؟',
      'دكتور، إذا نحط مصلحة المريض بالدرجة الأولى، شنو الخيار الأنسب؟',
      'دكتور، شنو المعلومات اللي ممكن تغيّر رأينا بالموضوع؟',
    ],
    P: [
      'دكتور، إذا نقارن الخيارين بنفس المعايير، شنو نقاط القوة والضعف بكل واحد؟',
      'برأيك شنو الميزة اللي موجودة بالعلاج الثاني؟',
      'شنو المعلومات اللي نحتاجها حتى تكون المقارنة عادلة؟',
    ],
  },
}

/**
 * The short prompts from the introductory table. Where the wording equals an existing row the
 * prompt is not a new record: that row is linked to the table instead (02, 07, 09 equal P1).
 */
export const INTRO_TABLE_PROMPTS: { skill: Skill; text: string }[] = [
  { skill: 'accuracy', text: 'دكتور، شلون نكدر نتأكد من هالمعلومة؟' },
  { skill: 'precision', text: 'من تكول النتائج مو زينة، شنو تحديداً اللي لاحظته؟' },
  { skill: 'depth', text: 'برأيك دكتور، شنو الأسباب اللي مخليّة المشكلة تستمر؟' },
  { skill: 'logic', text: 'دكتور، من خلال اللي شفناه، شنو الاستنتاج اللي ممكن نوصل إله؟' },
  { skill: 'fairness', text: 'دكتور، إذا نقارن الخيارين بنفس المعايير، شنو نقاط القوة والضعف بكل واحد؟' },
]

/** Near duplicates kept as linked variants (both directions are written by buildSeed). */
const NEAR_DUPLICATES: [string, string][] = [
  ['01-W1', '01-P1'],
  ['01-W5', '01-P1'],
  ['01-W2', '01-P2'],
  ['02-W1', '02-P1'],
  ['03-W2', '03-P1'],
  ['06-W5', '06-P2'],
  ['07-W4', '07-P3'],
  ['08-W4', '08-P1'],
  ['08-W5', '08-P2'],
  ['09-W2', '09-P1'],
]

/** Review guidance: source wording stays; the revision and the flag are kept beside it. */
const REVIEW_NOTES: Record<string, { flags: string[]; suggested_revision: string; note: string }> = {
  '01-W2': {
    flags: ['uncertain_wording'],
    suggested_revision: 'دكتور، إذا ماكو زحمة عليك، تكدر تنطيني مثال؟',
    note: 'Wording uncertain in the source.',
  },
  '07-W3': {
    flags: ['evidence_seeking', 'possibly_accuracy'],
    suggested_revision: 'دكتور، شنو بالـStudy يدعم هالاستنتاج؟',
    note: 'Evidence seeking; may fit Accuracy better. Suggested Logic wording beside it.',
  },
  '08-W2': {
    flags: ['potentially_leading'],
    suggested_revision: 'دكتور، شنو الأهم إلك من توازن بين الفائدة والمشكلة اللي ذكرتها؟',
    note: 'Potentially leading.',
  },
  '09-W1': {
    flags: ['statement_not_question'],
    suggested_revision: 'دكتور، أكو وجهة نظر بعدنا ما أخذناها بالحسبان؟',
    note: 'A statement, not a question.',
  },
}

/** D context bank: observable physician behaviour, a trainer hypothesis about the style, a sample answer (trainer only). */
const D_CONTEXTS = [
  {
    id: 'D1',
    text: 'الدكتور مستعجل ويگلك عندي دقيقة، شنو عندك؟',
    text_f: 'الدكتورة مستعجلة وتگلك عندي دقيقة، شنو عندك؟',
    style: 'Driver',
    sample: 'دكتور، شنو النقطة الأساسية تحديداً؟',
    sample_f: 'دكتورة، شنو النقطة الأساسية تحديداً؟',
  },
  {
    id: 'D2',
    text: 'الدكتور يريد يشوف الأرقام والتفاصيل قبل ما يناقش النتيجة.',
    text_f: 'الدكتورة تريد تشوف الأرقام والتفاصيل قبل ما تناقش النتيجة.',
    style: 'Analytical',
    sample: 'دكتور، ممكن توضحلي التفاصيل والمعطيات اللي اعتمدت عليها؟',
    sample_f: 'دكتورة، ممكن توضحيلي التفاصيل والمعطيات اللي اعتمدتي عليها؟',
  },
  {
    id: 'D3',
    text: 'الدكتور يحب يتأكد إنك فاهم وجهة نظره قبل ما تكمل.',
    text_f: 'الدكتورة تحب تتأكد إنك فاهم وجهة نظرها قبل ما تكمل.',
    style: 'Amiable',
    sample: 'دكتور، إذا ما تصير زحمة عليك، حاب أفهم وجهة نظرك أكثر.',
    sample_f: 'دكتورة، إذا ما تصير زحمة عليچ، حاب أفهم وجهة نظرچ أكثر.',
  },
  {
    id: 'D4',
    text: 'الدكتور متحمّس ويحچي عن تجربة صارت وياه بالعيادة.',
    text_f: 'الدكتورة متحمّسة وتحچي عن تجربة صارت وياها بالعيادة.',
    style: 'Expressive',
    sample: 'دكتور، حلوة هاي الفكرة، ممكن تحچيلي أكثر عن تجربتك وياها؟',
    sample_f: 'دكتورة، حلوة هاي الفكرة، ممكن تحچيلي أكثر عن تجربتچ وياها؟',
  },
] as const

/** Five registers for a single clarification (D comparison task). Labels are trainer-only. */
const REGISTERS = [
  { id: 'R1', label: 'Direct', text: 'دكتور، شنو تقصد تحديداً؟', text_f: 'دكتورة، شنو تقصدين تحديداً؟' },
  { id: 'R2', label: 'Professional', text: 'دكتور، ممكن توضحلي أكثر؟', text_f: 'دكتورة، ممكن توضحيلي أكثر؟' },
  { id: 'R3', label: 'Respectful', text: 'دكتور، إذا تسمحلي توضحلي أكثر؟', text_f: 'دكتورة، إذا تسمحيلي توضحيلي أكثر؟' },
  { id: 'R4', label: 'Relationship-oriented', text: 'دكتور، حاب أستفاد من خبرتك بهذا الموضوع.', text_f: 'دكتورة، حاب أستفاد من خبرتچ بهذا الموضوع.' },
  { id: 'R5', label: 'Highly deferential opening', text: 'دكتورنا المحترم، أنت سيد العارفين وأكيد نتعلم من حضرتك، تكدر توضحلي أكثر بخصوص هذا الموضوع؟', text_f: 'دكتورتنا المحترمة، إنتِ سيدة العارفين وأكيد نتعلم من حضرتچ، تكدرين توضحيلي أكثر بخصوص هذا الموضوع؟' },
] as const

const FEEDBACK_03 = [
  'اللي سويته زين',
  'سألت الدكتور حتى تفهم اعتراضه بشكل أوضح.',
  '',
  'الفرصة اللي فاتتك',
  'الدكتور گالك إنو هواية مرضى ما استفادوا، وإنت انتقلت مباشرة لشرح فوائد العلاج، بدون ما تعرف شكد عدد المرضى أو شنو يقصد بعدم الاستفادة.',
  '',
  'جرّب تسأل هيچ',
  'دكتور، إذا تسمحلي، تقريباً شكد عدد المرضى اللي لاحظت عليهم هالشي؟ وشنو التحسن اللي كنت تتوقعه؟',
].join('\n')

export const skillNum = (s: Skill) => SKILL_TITLES[s].num

/** The whole seed bank, in a stable order. Pure: the same call always returns the same rows. */
export function buildSeed(): SeedItem[] {
  const items: SeedItem[] = []
  for (const skill of SKILLS) {
    const n = skillNum(skill)
    const r = SKILL_ROWS[skill]
    items.push({ id: `${n}-S`, skill, code: 'S', kind: 'situation', source_group: 'situations', intended_skill: skill, text_ar: r.S, source_note: SITUATION_NOTE })
    items.push({ id: `${n}-H`, skill, code: 'H', kind: 'guided', source_group: 'situations', intended_skill: skill, text_ar: r.H, source_note: 'Optional guided question for the situation.' })
    r.W.forEach((text, i) => items.push({ id: `${n}-W${i + 1}`, skill, code: `W${i + 1}`, kind: 'worksheet', source_group: 'worksheet_set', intended_skill: skill, text_ar: text, source_note: WORKSHEET_NOTE }))
    r.P.forEach((text, i) => items.push({ id: `${n}-P${i + 1}`, skill, code: `P${i + 1}`, kind: 'practice', source_group: 'practice_set', intended_skill: skill, text_ar: text, source_note: PRACTICE_NOTE }))
  }
  const byId = new Map(items.map(i => [i.id, i]))
  const link = (a: string, b: string) => {
    const x = byId.get(a)!, y = byId.get(b)!
    x.linked_to = [...new Set([...(x.linked_to ?? []), b])]
    y.linked_to = [...new Set([...(y.linked_to ?? []), a])]
  }

  // Intro table: a new row only where the wording differs from every row of that skill.
  for (const p of INTRO_TABLE_PROMPTS) {
    const n = skillNum(p.skill)
    const same = items.find(i => i.skill === p.skill && i.text_ar === p.text)
    if (same) {
      same.source_note += ' Also listed in the introductory table.'
      continue
    }
    const id = `${n}-ALT`
    items.push({ id, skill: p.skill, code: 'ALT', kind: 'alternate', source_group: 'intro_table', intended_skill: p.skill, text_ar: p.text, source_note: 'Alternate short prompt from the introductory table.' })
    byId.set(id, items[items.length - 1])
    link(id, `${n}-P1`)
  }

  for (const [a, b] of NEAR_DUPLICATES) link(a, b)

  for (const [id, r] of Object.entries(REVIEW_NOTES)) {
    const item = byId.get(id)!
    item.flags = r.flags
    item.suggested_revision = r.suggested_revision
    item.meta = { ...(item.meta ?? {}), review_note: r.note }
  }

  items.push({
    id: 'X-1', skill: null, code: 'X1', kind: 'extra_scenario', source_group: 'extra_scenario', intended_skill: null,
    text_ar: 'دكتور، آني جربت علاجكم ويا كم مريض، وبصراحة ما شفت ذاك الفرق اللي تحچون عنه.',
    source_note: 'Extra spontaneous scenario. Fictional.',
  })
  items.push({
    id: '03-FB', skill: 'precision', code: 'FB', kind: 'feedback_example', source_group: 'trainer_feedback', intended_skill: 'precision',
    text_ar: FEEDBACK_03, trainer_only: true, linked_to: ['03-S'],
    meta: { when: 'Only when the rep clarified the concern, then moved to product features without asking how many or what outcome was expected.' },
    source_note: 'Trainer-only feedback example for 03 S.',
  })
  items.push({
    id: 'D-BASE', skill: 'clarity', code: 'DB', kind: 'base_situation', source_group: 'd_context_bank', intended_skill: 'clarity',
    text_ar: 'الدكتور گالك إن النتيجة مو مثل ما توقّع. تريد تفهم قصده.',
    text_ar_f: 'الدكتورة گالتلك إن النتيجة مو مثل ما توقّعت. تريد تفهم قصدها.',
    flags: ['ai_drafted_feminine'],
    source_note: 'Neutral clarity task used with every D context. Feminine variant AI-drafted (Claude), needs native review.',
  })
  for (const d of D_CONTEXTS) {
    items.push({
      id: d.id, skill: null, code: d.id, kind: 'context', source_group: 'd_context_bank', intended_skill: null,
      text_ar: d.text, text_ar_f: d.text_f,
      meta: { style_hypothesis: d.style, sample_answer: d.sample, sample_answer_f: d.sample_f, note: 'Style label is a trainer hypothesis about this moment, not a personality judgement.' },
      flags: ['ai_drafted_feminine'],
      source_note: 'Observable physician behaviour. Feminine variant and feminine sample answer AI-drafted (Claude), need native review.',
    })
  }
  for (const r of REGISTERS) {
    items.push({
      id: r.id, skill: 'clarity', code: r.id, kind: 'register', source_group: 'registers', intended_skill: 'clarity',
      text_ar: r.text, text_ar_f: r.text_f,
      meta: { register: r.label, ...(r.id === 'R4' ? { note: 'An opening: ask the learner to finish the question.' } : {}) },
      flags: ['ai_drafted_feminine'],
      source_note: 'Five registers for a single clarification. Feminine variant AI-drafted (Claude), needs native review.',
    })
  }
  return items
}

/** Expected counts, written from the prompt before the bank (see thinkingSeed.test.ts). */
export const EXPECTED_SEED_COUNT = 9 * 10 + 2 + 1 + 1 + 1 + 4 + 5

/** A row for public.thinking_items. */
export function seedRow(i: SeedItem) {
  return {
    id: i.id,
    skill: i.skill,
    code: i.code,
    kind: i.kind,
    source_group: i.source_group,
    intended_skill: i.intended_skill,
    version: 1,
    seed_version: SEED_VERSION,
    text_ar: i.text_ar,
    text_ar_f: i.text_ar_f ?? '',
    meta: i.meta ?? {},
    trainer_only: i.trainer_only ?? false,
    linked_to: i.linked_to ?? [],
    flags: i.flags ?? [],
    suggested_revision: i.suggested_revision ?? '',
    source_note: i.source_note,
    provenance: 'seed',
  }
}

const sqlText = (v: string) => `'${v.replace(/'/g, "''")}'`
const sqlArr = (a: string[]) => `array[${a.map(sqlText).join(', ')}]::text[]`

/**
 * The same seed as plain SQL, for the SQL editor or a test database. Re-runnable: an id that
 * already exists is left exactly as it is, so trainer edits and review states are kept.
 */
export function seedInsertSql(): string {
  const values = buildSeed().map(seedRow).map(r =>
    `(${[sqlText(r.id), r.skill ? sqlText(r.skill) : 'null', sqlText(r.code), sqlText(r.kind), sqlText(r.source_group),
      r.intended_skill ? sqlText(r.intended_skill) : 'null', r.version, r.seed_version, sqlText(r.text_ar), sqlText(r.text_ar_f),
      `${sqlText(JSON.stringify(r.meta))}::jsonb`, r.trainer_only, sqlArr(r.linked_to), sqlArr(r.flags),
      sqlText(r.suggested_revision), sqlText(r.source_note), sqlText(r.provenance)].join(', ')})`)
  return `insert into public.thinking_items (id, skill, code, kind, source_group, intended_skill, version, seed_version, text_ar, text_ar_f, meta, trainer_only, linked_to, flags, suggested_revision, source_note, provenance)
values
${values.join(',\n')}
on conflict (id) do nothing;`
}
