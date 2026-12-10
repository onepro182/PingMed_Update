/* PingMed — filtre de domaine : l'assistant ne traite que la santé.
 * Analyse locale, avant tout envoi au modèle. Aucun appel réseau. */
(function () {
  const MED = [
    // français — spécialités et anatomie
    'medec', 'médec', 'medical', 'médical', 'cliniq', 'clinique', 'chirurg', 'chirurgi', 'patient', 'malade',
    'cardio', 'cardiologue', 'coeur', 'cœur', 'coronar', 'myocard', 'angor', 'infarctus', 'avc', 'avc', 'artere', 'artère',
    'pneumo', 'poumon', 'bronch', 'asthme', 'dyspnee', 'dyspnée', 'toux', 'expectoration', 'plevre', 'pneumonie',
    'gastro', 'estomac', 'intestin', 'colon', 'foie', 'hepat', 'hépat', 'pancreas', 'pancréas', 'rectum', 'anus',
    'nephro', 'néphro', 'rein', 'renale', 'rénale', 'vesie', 'vessie', 'prostate', 'urinaire', 'diurese', 'diurèse',
    'neuro', 'cerveau', 'cephale', 'céphal', 'migraine', 'epileps', 'épileps', 'convuls', 'paresthes', 'paresthés',
    'derm', 'peau', 'eruption', 'éruption', 'eczema', 'eczéma', 'psoriasis', 'lesion', 'lésion', 'plaie', 'brulure', 'brûlure',
    'endocrin', 'thyroid', 'thyroïd', 'diabete', 'diabète', 'glycem', 'glycém', 'insuline', 'obesite', 'obésité',
    'gyneco', 'gynéco', 'grossesse', 'enceinte', 'uterus', 'utérus', 'ovair', 'menstru', 'contracept',
    'pediatr', 'pédiatr', 'nourrisson', 'enfant', 'nouveau-ne', 'nouveau-né', 'vaccin',
    'ophtalm', 'oeil', 'œil', 'vision', 'retine', 'rétine', 'cataracte', 'glaucome',
    'orl', 'oreille', 'angine', 'pharyng', 'sinus', 'larynx', 'audition', 'vertige',
    'rhumato', 'articul', 'arthrose', 'arthrite', 'lombalg', 'sciatique', 'fracture', 'entorse', 'tendon', 'os ',
    'psychiatr', 'depress', 'dépress', 'anxiete', 'anxiété', 'psychose', 'bipolaire', 'insomnie', 'suicid',
    'infect', 'infection', 'fievre', 'fièvre', 'sepsis', 'septicem', 'septicém', 'antibiot', 'antibioth', 'virus', 'bacterie', 'bactérie',
    'cancer', 'tumeur', 'metastase', 'métastase', 'oncolog', 'chimiother', 'radiotherap', 'radiothérap',
    'symptom', 'syndrome', 'patholog', 'maladie', 'diagnostic', 'traitement', 'therapeut', 'thérapeut', 'posolog', 'ordonnance',
    'examen', 'bilan', 'analyse', 'biolog', 'radiograph', 'scanner', 'irm', 'echograph', 'échograph', 'ecg', 'electrocardio', 'électrocardio',
    'tension', 'hypertens', 'hypotens', 'pouls', 'rythme', 'arythmie', 'fibrillation', 'tachycard', 'bradycard',
    'douleur', 'doul', 'algie', 'fractur', 'hemorr', 'hémorr', 'anemie', 'anémie', 'thrombos', 'embolie', 'oedeme', 'œdème',
    'allergie', 'allergiq', 'asthmatiq', 'chronique', 'aigu', 'aiguë', 'urgence', 'reanimation', 'réanimation', 'soins intensifs',
    'grossess', 'accouch', 'cesarienne', 'césarienne', 'post-op', 'preoper', 'préopér', 'anesthes', 'anesthés',
    'creatinine', 'créatinine', 'uree', 'urée', 'sodium', 'potassium', 'chlor', 'bicarbon', 'calcium', 'albumine', 'lipide', 'cholesterol', 'cholestérol',
    'hemoglobin', 'hémoglobin', 'plaquette', 'leucocyte', 'globule', 'crp', 'vs ', 'procalciton',
    'seringue', 'perfusion', 'catheter', 'cathéter', 'suture', 'bloc operatoire', 'bloc opératoire', 'steril', 'stéril',
    'consultation', 'cabinet', 'dossier', 'antecedent', 'antécédent', 'comorbid', 'pronostic', 'evolution', 'évolution',
    'vaccination', 'serolog', 'sérolog', 'depistage', 'dépistage', 'prevention', 'prévention',
    // anglais
    'medical', 'medicine', 'doctor', 'physician', 'surgeon', 'surgery', 'patient', 'clinical', 'diagnosis', 'disease',
    'symptom', 'treatment', 'therapy', 'dose', 'dosage', 'prescription', 'drug', 'infection', 'fever', 'pain', 'cancer',
    'blood', 'heart', 'lung', 'kidney', 'liver', 'brain', 'fracture', 'wound', 'allergy', 'pregnan', 'child', 'vaccine',
    'x-ray', 'mri', 'ct scan', 'ultrasound', 'biopsy', 'tumor', 'tumour', 'diabetes', 'hypertension', 'asthma', 'stroke',
    // arabe (translittéré et darija)
    'tbib', 'طبيب', 'مرض', 'مريض', 'صح', 'صحة', 'دوا', 'دواء', 'علاج', 'تشخيص', 'أعراض', 'اعراض', 'وجع', 'wja3', 'sxana', 'skhana',
    'sokhana', 'sukhana', 'kohha', 'ko7ha', 'sukkar', 'sokkar', 'tensi', 'dama', 'dam ', 'rras', 'kerch', 'ma3da', 'meda',
    'kelya', 'kliya', 'kbd', 'kebda', '9alb', 'qalb', '3dam', '3dem', '3ain', 'wden', 'snana', 'jeld', '3dam', 'horma',
    'حرارة', 'سخانة', 'كحة', 'سعال', 'سكر', 'ضغط', 'دم', 'راس', 'كرش', 'معدة', 'كلي', 'كبد', 'قلب', 'عضم', 'عين', 'ودن', 'سن', 'جلد',
    'عملية', 'جراحة', 'فحص', 'تحليل', 'أشعة', 'اشعة', 'وصفة', 'دوايا', 'حساسية', 'حمل', 'طفل', 'تلقيح', 'سرطان', 'سكري', 'ضغط الدم',
  ];

  const OFF = [
    // code / informatique
    'javascript', 'python', 'html', 'css', 'php', 'react', 'node.js', 'sql', 'git ', 'github', 'bug', 'code source', 'programmation',
    'compiler', 'algorithme', 'base de donnees', 'base de données', 'serveur web', 'site web', 'wordpress', 'api key', 'deploiement', 'déploiement',
    // commerce / finance
    'facture', 'devis', 'comptabilit', 'bilan financier', 'salaire', 'paie', 'impot', 'impôt', 'tva', 'banque', 'credit bancaire', 'crédit bancaire',
    'bourse', 'crypto', 'bitcoin', 'trading', 'assurance auto', 'prix du marche', 'prix du marché', 'marketing', 'publicit', 'vente', 'client',
    // sport / loisirs
    'football', 'match de', 'liga', 'coupe du monde', 'basket', 'tennis', 'psg', 'real madrid', 'barca', 'messi', 'ronaldo',
    'film', 'serie netflix', 'série netflix', 'musique', 'chanson', 'playlist', 'jeu video', 'jeu vidéo', 'console', 'playstation',
    // cuisine
    'recette', 'cuisine', 'gateau', 'gâteau', 'pizza', 'tajine', 'couscous', 'restaurant', 'menu du jour',
    // scolaire / culture générale
    'poeme', 'poème', 'poesie', 'poésie', 'histoire drole', 'blague', 'devoir', 'exercice de math', 'equation', 'équation', 'physique quantique',
    'traduction', 'traduire', 'resume de livre', 'résumé de livre', 'philosophie', 'religion', 'hadith', 'coran', 'verset',
    'meteo', 'météo', 'capitale de', 'president', 'président', 'election', 'élection', 'politique', 'voyage', 'hotel', 'hôtel', 'billet avion',
    'cv ', 'lettre de motivation', 'entretien d embauche', 'offre d emploi', 'instagram', 'tiktok', 'facebook', 'followers', 'influenceur',
    'amour', 'romantique', 'mariage', 'divorce', 'sms a', 'draguer',
    'شعر', 'أكلة', 'طبخ', 'كرة القدم', 'مباراة', 'أغنية', 'فيلم', 'لعبة', 'سفر', 'فندق', 'سيرة ذاتية', 'وظيفة', 'حب', 'زواج', 'طقس',
  ];

  const MED_RE = MED.map((w) => w.trim()).filter(Boolean);
  const OFF_RE = OFF.map((w) => w.trim()).filter(Boolean);

  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  function countHits(text, list) {
    let n = 0;
    const hits = [];
    for (const term of list) {
      const needle = norm(term);
      if (!needle) continue;
      if (text.includes(needle)) { n += 1; hits.push(term); }
    }
    return { n, hits };
  }

  const GREET = ['bonjour', 'bonsoir', 'salut', 'salam', 'assalam', 'hello', 'hi ', 'مرحبا', 'السلام', 'اهلا', 'أهلا', 'صباح', 'مساء'];
  const CODE = ['```', 'function(', 'function (', 'def ', 'class ', '<html', 'import ', 'console.log', 'select * from', '<?php', 'npm ', 'git clone', 'docker '];

  function check(text, opts) {
    const raw = String(text || '').trim();
    const hasImage = !!(opts && opts.hasImage);
    if (!raw) return { allow: hasImage, reason: hasImage ? 'image' : 'empty' };
    const text2 = norm(raw);
    const med = countHits(text2, MED_RE);
    const off = countHits(text2, OFF_RE);
    const words = raw.split(/\s+/).filter(Boolean).length;
    // une photo de résultat est un contenu de santé : on ne bloque pas sa légende
    if (hasImage) {
      if (med.n === 0 && off.n > 0) return { allow: false, reason: 'off-domain', med: 0, off: off.n };
      return { allow: true, reason: 'image' };
    }
    // une demande de code ou d'informatique est refusée même si elle parle de « patients »
    if (CODE.some((c) => text2.includes(norm(c)))) return { allow: false, reason: 'code', med: med.n, off: off.n };
    if (med.n > 0) return { allow: true, reason: 'medical', med: med.n, off: off.n };
    if (off.n > 0) return { allow: false, reason: 'off-domain', med: 0, off: off.n };
    if (words <= 4 && GREET.some((x) => text2.includes(norm(x)))) return { allow: true, reason: 'greeting' };
    if (words <= 6) return { allow: true, reason: 'short' };
    return { allow: false, reason: 'unknown', med: 0, off: 0 };
  }

  /* Contrôle de la réponse : si elle dérive nettement hors santé, elle n'est pas
   * affichée comme réponse. Analyse locale, sans le modèle. */
  function checkReply(text) {
    const raw = String(text || '').trim();
    if (!raw) return { allow: true, reason: 'empty' };
    const low = norm(raw);
    const med = countHits(low, MED_RE);
    const off = countHits(low, OFF_RE);
    const words = raw.split(/\s+/).filter(Boolean).length;
    if (CODE.some((c) => low.includes(norm(c)))) return { allow: false, reason: 'code', med: med.n, off: off.n };
    if (off.n > 0 && med.n === 0) return { allow: false, reason: 'off-domain', med: 0, off: off.n };
    if (words > 60 && med.n === 0) return { allow: false, reason: 'no-medical-content', med: 0, off: off.n };
    return { allow: true, reason: 'ok', med: med.n, off: off.n };
  }

  window.MEDGUARD = { check, checkReply, norm, medTerms: MED_RE.length, offTerms: OFF_RE.length };
})();
