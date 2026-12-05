// Arabic wording for the validation and save errors the manager setup APIs return. The server
// writes them in English as "field.path: message" (src/schemas/validation.ts) or as a short
// sentence; this turns known ones into Arabic and anything unknown into a plain Arabic line,
// so a manager using Arabic never sees English. English screens keep the server text as is.
// Dashboard-only: rep pages never import this file.

const FIELD: Record<string, string> = {
  name: 'الاسم', productName: 'اسم المنتج', indication: 'الاستطباب', items: 'البنود', text: 'النص', en: 'النص الإنجليزي', ar: 'النص العربي',
  kind: 'النوع', sources: 'المصادر', title: 'العنوان', type: 'النوع', reference: 'المرجع', version: 'الإصدار', status: 'الحالة',
  topics: 'المواضيع', arabicReviewed: 'مراجعة النص العربي', externalSystem: 'النظام الخارجي', externalId: 'المعرّف الخارجي',
  stages: 'المراحل', description: 'الوصف', weight: 'الوزن', optional: 'مرحلة اختيارية', order: 'الترتيب', id: 'المعرّف',
  expectedBehaviors: 'السلوكيات المتوقعة', prohibitedBehaviors: 'السلوكيات المحظورة', requiredEvidence: 'الأدلة المطلوبة',
  coachingPrompts: 'أسئلة التوجيه', terminology: 'تسمياتك للسلوكيات', dimensionTerms: 'تسميات درجات القدرات',
  therapeuticArea: 'المجال العلاجي', physician: 'الطبيب', specialty: 'تخصص الطبيب', seniority: 'درجة الطبيب', style: 'أسلوب التواصل',
  relationshipStage: 'مرحلة العلاقة', adoptionAttitude: 'الموقف من تبنّي المنتج', mainConcerns: 'مخاوف الطبيب الرئيسية',
  hiddenConcern: 'المخاوف الخفية', competitorSituation: 'وضع المنافسين', patientPopulation: 'فئة المرضى', visitPurpose: 'هدف الزيارة',
  learningObjectives: 'أهداف التعلّم', expectedCompetencies: 'المهارات المطلوب التدرّب عليها', difficulty: 'الصعوبة', language: 'اللغة',
  arabicVariant: 'اللهجة العربية', availableTimeMin: 'الوقت المتاح', desiredNextStep: 'الخطوة التالية المطلوبة',
  requiredObjections: 'الاعتراضات الإلزامية', optionalObjections: 'الاعتراضات الاختيارية', scoringCriteria: 'السلوكيات التي تركّز عليها الملاحظات',
  behavior: 'السلوك', emphasis: 'درجة التركيز', coachInstructions: 'تعليمات المدرب', knowledgePackId: 'حزمة المعرفة', dueAt: 'تاريخ الاستحقاق',
}

/** "items[0].sources[1].title" -> "البنود ١ ‹ المصادر ٢ ‹ العنوان" style: each part named, positions counted from 1. */
function fieldName(path: string): string {
  return path.split('.').map(part => {
    const m = /^(\w+)(?:\[(\d+)\])?$/.exec(part)
    if (!m) return 'حقل'
    const label = FIELD[m[1]] ?? 'حقل'
    return m[2] !== undefined ? `${label} ${Number(m[2]) + 1}` : label
  }).join(' › ')
}

// Message part after "path: ": the first rule whose pattern matches gives the Arabic.
const MESSAGES: Array<[RegExp, (m: RegExpExecArray) => string]> = [
  [/^is required$/, () => 'مطلوب'],
  [/^is required \(en and\/or ar\)$/, () => 'مطلوب (بالإنجليزية أو العربية)'],
  [/^needs English and\/or Arabic text$/, () => 'يحتاج نصاً بالإنجليزية أو العربية'],
  [/^must be at most (\d+) characters$/, m => `يجب ألا يزيد على ${m[1]} حرفاً`],
  [/^must be text$/, () => 'يجب أن يكون نصاً'],
  [/^must be one of: .*$/, () => 'قيمة غير مسموح بها'],
  [/^must be a whole number from (-?\d+) to (-?\d+)$/, m => `يجب أن يكون عدداً صحيحاً من ${m[1]} إلى ${m[2]}`],
  [/^must be a number from (\S+) to (\S+)$/, m => `يجب أن يكون رقماً من ${m[1]} إلى ${m[2]}`],
  [/^must be true or false$/, () => 'قيمة غير صالحة'],
  [/^needs at least (\d+) item\(s\)$/, m => (m[1] === '1' ? 'يحتاج بنداً واحداً على الأقل' : `يحتاج ${m[1]} بنود على الأقل`)],
  [/^must be a list of non-empty text$/, () => 'يجب أن يكون قائمة نصوص غير فارغة'],
  [/^allows at most (\d+) items$/, m => `يسمح بـ ${m[1]} بنداً كحدّ أقصى`],
  [/^items must be at most (\d+) characters$/, m => `يجب ألا يزيد كل بند على ${m[1]} حرفاً`],
  [/^unknown value\(s\): .*$/, () => 'يحتوي قيمة غير معروفة'],
  [/^must be an object$|^must be \{en\?, ar\?\}$|^must be a list$/, () => 'صيغة غير صالحة'],
  [/^only applies when language is "ar"$/, () => 'تنطبق فقط عندما تكون اللغة العربية'],
  [/^only "iraqi" can be run today$/, () => 'اللهجة العراقية فقط متاحة حالياً'],
  [/^"(.+)" is not a capability dimension$/, () => 'ليست من درجات القدرات'],
  [/^"(.+)" is not in the behavior ontology$/, () => 'ليس من سلوكيات التطبيق'],
  [/^duplicate (?:stage )?id "(.+)"$/, () => 'معرّف مكرّر'],
  [/^duplicate order (\d+)$/, () => 'ترتيب مكرّر'],
  [/^must not repeat a required objection type$/, () => 'لا يجوز تكرار اعتراض إلزامي'],
  [/^an approved clinical fact needs at least one source$/, () => 'الحقيقة السريرية المعتمدة تحتاج مصدراً واحداً على الأقل'],
  [/^at least one stage must be required$/, () => 'يجب أن تكون مرحلة واحدة على الأقل غير اختيارية'],
  [/^at least one stage needs weight > 0$/, () => 'تحتاج مرحلة واحدة على الأقل وزناً أكبر من صفر'],
  [/^needs at least one stage$/, () => 'تحتاج مرحلة واحدة على الأقل'],
  [/^a behavior cannot be both expected and prohibited in the same stage$/, () => 'لا يمكن أن يكون السلوك متوقعاً ومحظوراً في المرحلة نفسها'],
  [/^not a date$/, () => 'ليس تاريخاً صالحاً'],
]

// Whole-message errors (no field path).
const SENTENCES: Record<string, string> = {
  'already assigned': 'مُسند مسبقاً.',
  'approve at least one item before approving the pack': 'اعتمد بنداً واحداً على الأقل قبل اعتماد الحزمة.',
  'could not save knowledge pack': 'تعذّر حفظ حزمة المعرفة.',
  'could not save methodology': 'تعذّر حفظ المنهجية.',
  'could not save scenario': 'تعذّر حفظ السيناريو.',
  'not a manager': 'هذا الإجراء للمديرين فقط.',
  'knowledge pack not found': 'لم يتم العثور على حزمة المعرفة.',
  'methodology not found': 'لم يتم العثور على المنهجية.',
  'rep not in your company': 'المندوب ليس من فريقك.',
  'scenario not found': 'لم يتم العثور على السيناريو.',
  'another methodology is already active': 'هناك منهجية أخرى مفعّلة بالفعل.',
  'could not change the pack status': 'تعذّر تغيير حالة الحزمة.',
  // Error codes some routes return instead of sentences.
  storage_unavailable: 'الخدمة غير متاحة الآن. حاول مرة أخرى.',
  forbidden: 'ليست لديك صلاحية لهذا الإجراء.',
  unauthorized: 'انتهت الجلسة. سجّل الدخول مرة أخرى.',
  bad_request: 'طلب غير صالح.',
  not_found: 'هذه الميزة غير متاحة.',
}

export const UNKNOWN_ERROR_AR = 'تعذّر الحفظ بسبب خطأ في البيانات. راجع الحقول وحاول مرة أخرى.'

/** One server error in Arabic. Never returns English. */
export function serverErrorAr(raw: string): string {
  const msg = raw.trim()
  if (SENTENCES[msg]) return SENTENCES[msg]
  const sep = msg.indexOf(': ')
  if (sep > 0 && /^[\w.[\]]+$/.test(msg.slice(0, sep))) {
    const path = msg.slice(0, sep)
    const rest = msg.slice(sep + 2)
    for (const [re, ar] of MESSAGES) {
      const m = re.exec(rest)
      if (m) return `${fieldName(path)}: ${ar(m)}`
    }
    return `${fieldName(path)}: قيمة غير صالحة`
  }
  return UNKNOWN_ERROR_AR
}

/** Server errors for the current language: Arabic when the app is Arabic, unchanged otherwise. */
export const localizeServerErrors = (errors: string[], lang: 'en' | 'ar'): string[] =>
  lang === 'ar' ? errors.map(serverErrorAr) : errors
