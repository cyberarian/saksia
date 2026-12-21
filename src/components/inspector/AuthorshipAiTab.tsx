import React, { useEffect, useState } from 'react';
import { Check, Copy, Plus, Search, Trash2 } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  AI_DELEGATION_CATEGORIES,
  CREDIT_ROLES,
  GAIDET_LEVELS,
  isValidOrcid,
  type AiDisclosureRecord,
  type ContributorRecord,
  type CreditRole,
} from '../../types/provenance';

interface AuthorshipAiTabProps {
  docId: string;
  contributors: ContributorRecord[];
  aiDisclosures: AiDisclosureRecord[];
  onSaveContributors: (contributors: ContributorRecord[]) => Promise<void>;
  onSaveAiDisclosures: (disclosures: AiDisclosureRecord[]) => Promise<void>;
}

export const AuthorshipAiTab: React.FC<AuthorshipAiTabProps> = ({
  docId,
  contributors,
  aiDisclosures,
  onSaveContributors,
  onSaveAiDisclosures,
}) => {
  const { lang, t } = useLanguage();
  const [localContributors, setLocalContributors] = useState<ContributorRecord[]>(contributors);
  const [localDisclosures, setLocalDisclosures] = useState<AiDisclosureRecord[]>(aiDisclosures);
  const [disclosureLang, setDisclosureLang] = useState<'en' | 'id'>(lang);
  const [copiedDisclosure, setCopiedDisclosure] = useState(false);
  const [savingContrib, setSavingContrib] = useState(false);
  const [savingAi, setSavingAi] = useState(false);
  const [lookupMsg, setLookupMsg] = useState<string | null>(null);

  useEffect(() => {
    setDisclosureLang(lang);
  }, [lang]);

  useEffect(() => {
    setLocalContributors(contributors);
  }, [contributors]);

  useEffect(() => {
    setLocalDisclosures(aiDisclosures);
  }, [aiDisclosures]);

  const handleAddContributor = () => {
    setLocalContributors((prev) => [
      ...prev,
      {
        id: `contrib_${Date.now()}`,
        doc_id: docId,
        name: '',
        orcid: '',
        ror_id: '',
        affiliation: '',
        credit_roles: ['Conceptualization', 'Writing – original draft'],
      },
    ]);
  };

  const toggleRole = (idx: number, role: CreditRole) => {
    setLocalContributors((prev) =>
      prev.map((c, i) => {
        if (i !== idx) return c;
        const exists = c.credit_roles.includes(role);
        return {
          ...c,
          credit_roles: exists
            ? c.credit_roles.filter((r) => r !== role)
            : [...c.credit_roles, role],
        };
      }),
    );
  };

  const lookupOrcid = async (idx: number) => {
    const target = localContributors[idx];
    if (!target.orcid.trim()) return;
    setLookupMsg(null);
    try {
      const res = await fetch(`/api/lookup/orcid/${encodeURIComponent(target.orcid.trim())}`);
      const data = (await res.json()) as { name?: string; orcid?: string; error?: string };
      if (!res.ok || !data.name) {
        setLookupMsg(
          data.error ||
            t(
              'ORCID lookup did not return a public name.',
              'Pencarian ORCID tidak mengembalikan nama publik.',
            ),
        );
        return;
      }
      setLocalContributors((prev) =>
        prev.map((c, i) =>
          i === idx ? { ...c, name: data.name || c.name, orcid: data.orcid || c.orcid } : c,
        ),
      );
      setLookupMsg(t(`Verified ORCID ${data.orcid}: ${data.name}`, `ORCID terverifikasi ${data.orcid}: ${data.name}`));
    } catch {
      setLookupMsg(t('Unable to reach public ORCID API.', 'Tidak dapat menghubungi API publik ORCID.'));
    }
  };

  const lookupRor = async (idx: number) => {
    const target = localContributors[idx];
    const query = target.affiliation.trim();
    if (!query) return;
    setLookupMsg(null);
    try {
      const res = await fetch(`/api/lookup/ror?q=${encodeURIComponent(query)}`);
      const data = (await res.json()) as {
        organizations?: Array<{ rorId: string; name: string }>;
      };
      const first = data.organizations?.[0];
      if (!first) {
        setLookupMsg(t('No matching institution found in ROR registry.', 'Tidak ada institusi yang cocok di registri ROR.'));
        return;
      }
      setLocalContributors((prev) =>
        prev.map((c, i) =>
          i === idx ? { ...c, affiliation: first.name, ror_id: first.rorId } : c,
        ),
      );
      setLookupMsg(t(`Matched ROR ${first.rorId}: ${first.name}`, `ROR cocok ${first.rorId}: ${first.name}`));
    } catch {
      setLookupMsg(t('Unable to reach ROR API.', 'Tidak dapat menghubungi API ROR.'));
    }
  };

  const handleAddDisclosure = () => {
    setLocalDisclosures((prev) => [
      ...prev,
      {
        id: `ai_${Date.now()}`,
        doc_id: docId,
        tool_name: 'Language Model Assistant',
        model_version: '2026',
        delegation_category: AI_DELEGATION_CATEGORIES[2],
        scope_note: '',
        human_oversight_note: 'All outputs verified and edited by the listed human authors.',
        gaidet_level: GAIDET_LEVELS[1],
      },
    ]);
  };

  const generateDisclosureText = () => {
    if (localDisclosures.length === 0) {
      return disclosureLang === 'en'
        ? 'AI Disclosure (ICMJE/COPE): No AI delegation entries have been logged yet.'
        : 'Pernyataan Penggunaan AI (DIKTI/BRIN): Belum ada catatan delegasi AI yang didaftarkan.';
    }

    const humanOnly = localDisclosures.every((d) =>
      d.delegation_category.startsWith('None'),
    );

    if (humanOnly) {
      return disclosureLang === 'en'
        ? 'AI & Authorship Disclosure (ICMJE / COPE / GAIDeT Level 0): The authors declare that no generative AI or large language model tools were used in the conceptualization, analysis, drafting, or reference curation of this manuscript. Full human accountability is assumed by the listed CRediT contributors.'
        : 'Pernyataan Transparansi AI (DIKTI/BRIN & Dewan Pers — GAIDeT Level 0): Para penulis menyatakan bahwa tidak ada alat AI generatif maupun model bahasa besar yang digunakan dalam penyusunan, analisis, maupun kurasi referensi naskah ini. Seluruh akuntabilitas ilmiah dipegang penuh oleh penulis.';
    }

    if (disclosureLang === 'en') {
      const items = localDisclosures
        .map(
          (d) =>
            `${d.tool_name}${d.model_version ? ` (${d.model_version})` : ''} was delegated for ${d.delegation_category} [${d.gaidet_level}]. Scope: ${d.scope_note || 'Editorial assistance'}. Human oversight: ${d.human_oversight_note || 'Verified by corresponding author'}.`,
        )
        .join(' ');
      return `AI Delegation Statement (ICMJE / COPE / GAIDeT): ${items} The human authors take full responsibility for the integrity, factual accuracy, and bibliographic validity of the manuscript.`;
    }

    const itemsId = localDisclosures
      .map(
        (d) =>
          `${d.tool_name}${d.model_version ? ` (${d.model_version})` : ''} digunakan untuk ${d.delegation_category} [${d.gaidet_level}]. Ruang lingkup: ${d.scope_note || 'Penyuntingan naskah'}. Pengawasan manusia: ${d.human_oversight_note || 'Diverifikasi oleh penulis korespondensi'}.`,
      )
      .join(' ');
    return `Pernyataan Delegasi AI (Kepatuhan DIKTI/BRIN & COPE): ${itemsId} Seluruh penulis manusia bertanggung jawab penuh atas keakuratan ilmiah dan keabsahan seluruh rujukan naskah ini.`;
  };

  const statementText = generateDisclosureText();

  const copyStatement = async () => {
    await navigator.clipboard.writeText(statementText);
    setCopiedDisclosure(true);
    setTimeout(() => setCopiedDisclosure(false), 1800);
  };

  const inputClass =
    'text-xs px-2.5 py-1.5 bg-white dark:bg-[#0a0a0a] text-neutral-950 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-[#737373] border border-neutral-300 dark:border-[#404040] rounded-[6px] focus:outline-2 focus:outline-[#00a663] dark:focus:outline-[#00dc82]';

  return (
    <div className="space-y-7">
      {/* Section 1: CRediT Contributors */}
      <div>
        <div className="flex items-center justify-between gap-3 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-neutral-950 dark:text-white">
              {t('Authorship & CRediT Roles (14-Role Taxonomy)', 'Kepenulisan & Peran CRediT (14 Peran)')}
            </h3>
            <p className="text-xs text-neutral-500 dark:text-[#a1a1a1]">
              {t('Verify identities via ORCID & institutional ROR IDs', 'Verifikasi identitas melalui ORCID & ROR institusi')}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleAddContributor}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-neutral-800 dark:text-[#e5e5e5] bg-white dark:bg-[#0a0a0a] border border-neutral-300 dark:border-[#404040] hover:bg-neutral-100 dark:hover:bg-[#171717] rounded-[6px] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('Add Author', 'Tambah Penulis')}</span>
            </button>
            <button
              type="button"
              disabled={savingContrib}
              onClick={async () => {
                setSavingContrib(true);
                try {
                  await onSaveContributors(localContributors);
                } finally {
                  setSavingContrib(false);
                }
              }}
              className="px-3 py-1.5 text-xs font-medium text-white dark:text-[#171717] bg-[#171717] dark:bg-white hover:bg-neutral-800 dark:hover:bg-neutral-200 rounded-[6px] cursor-pointer"
            >
              {savingContrib ? t('Saving...', 'Menyimpan...') : t('Save Authors', 'Simpan Penulis')}
            </button>
          </div>
        </div>

        {lookupMsg && (
          <div className="mb-3 px-3 py-2 text-xs text-[#006b40] dark:text-[#75edae] bg-[#e6fbf2] dark:bg-[#091f16] border border-[#9be9c6] dark:border-[#083e28] rounded-[6px]">
            {lookupMsg}
          </div>
        )}

        <div className="space-y-3">
          {localContributors.map((c, idx) => (
            <div key={c.id} className="p-4 border border-neutral-200 dark:border-[#262626] rounded-[8px] bg-neutral-50/40 dark:bg-[#0a0a0a] space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1">
                  <input
                    type="text"
                    placeholder={t('Full Name', 'Nama Lengkap')}
                    value={c.name}
                    onChange={(e) =>
                      setLocalContributors((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item)),
                      )
                    }
                    className={`${inputClass} font-medium`}
                  />
                  <div className="space-y-1">
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        placeholder="ORCID (0000-0002-...)"
                        value={c.orcid}
                        onChange={(e) =>
                          setLocalContributors((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, orcid: e.target.value } : item,
                            ),
                          )
                        }
                        className={`${inputClass} flex-1 font-mono`}
                      />
                      <button
                        type="button"
                        onClick={() => lookupOrcid(idx)}
                        title={t('Verify ORCID', 'Verifikasi ORCID')}
                        className="px-2 py-1.5 text-xs font-medium text-neutral-700 dark:text-[#e5e5e5] bg-neutral-100 dark:bg-[#171717] border border-neutral-300 dark:border-[#404040] hover:bg-neutral-200 dark:hover:bg-[#222222] rounded-[6px] shrink-0 cursor-pointer"
                      >
                        <Search className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {c.orcid.trim().length > 0 && !isValidOrcid(c.orcid) && (
                      <div className="text-[11px] text-amber-700 dark:text-[#fdc700]">
                        {t(
                          'Invalid ORCID format or checksum — excluded from PDS score.',
                          'Format atau checksum ORCID tidak valid — tidak dihitung ke skor PDS.',
                        )}
                      </div>
                    )}
                  </div>
                  <div className="flex gap-1.5 sm:col-span-2">
                    <input
                      type="text"
                      placeholder={t('Institution / Affiliation', 'Institusi / Afiliasi')}
                      value={c.affiliation}
                      onChange={(e) =>
                        setLocalContributors((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, affiliation: e.target.value } : item,
                          ),
                        )
                      }
                      className={`${inputClass} flex-1`}
                    />
                    <input
                      type="text"
                      placeholder="ROR ID"
                      value={c.ror_id}
                      onChange={(e) =>
                        setLocalContributors((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, ror_id: e.target.value } : item,
                          ),
                        )
                      }
                      className={`${inputClass} w-28 font-mono`}
                    />
                    <button
                      type="button"
                      onClick={() => lookupRor(idx)}
                      title={t('Lookup ROR ID', 'Cari ROR ID')}
                      className="px-2.5 py-1.5 text-xs font-medium text-neutral-700 dark:text-[#e5e5e5] bg-neutral-100 dark:bg-[#171717] border border-neutral-300 dark:border-[#404040] hover:bg-neutral-200 dark:hover:bg-[#222222] rounded-[6px] shrink-0 cursor-pointer"
                    >
                      ROR
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setLocalContributors((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="p-1 text-neutral-400 dark:text-[#737373] hover:text-red-700 dark:hover:text-[#ff6467] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div>
                <div className="text-[11px] font-medium text-neutral-500 dark:text-[#737373] mb-1.5">
                  {t(
                    `CRediT Roles (${c.credit_roles.length} selected)`,
                    `Peran CRediT (${c.credit_roles.length} dipilih)`,
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CREDIT_ROLES.map((role) => {
                    const active = c.credit_roles.includes(role);
                    return (
                      <button
                        key={role}
                        type="button"
                        onClick={() => toggleRole(idx, role)}
                        className={`px-2 py-1 text-[11px] font-medium rounded-[6px] border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#e6fbf2] dark:bg-[#091f16] text-[#006b40] dark:text-[#75edae] border-[#00a663] dark:border-[#083e28]'
                            : 'bg-white dark:bg-[#111111] text-neutral-600 dark:text-[#a1a1a1] border-neutral-200 dark:border-[#262626] hover:border-neutral-300 dark:hover:border-[#404040]'
                        }`}
                      >
                        {role}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Section 2: AI Delegation Log */}
      <div className="pt-6 border-t border-neutral-200 dark:border-[#262626]">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-neutral-950 dark:text-white">
              {t('AI Delegation Log (ICMJE / COPE / GAIDeT)', 'Log Delegasi AI (ICMJE / COPE / GAIDeT)')}
            </h3>
            <p className="text-xs text-neutral-500 dark:text-[#a1a1a1]">
              {t(
                'Record tool scope and human verification rather than guessing AI percentages',
                'Catat ruang lingkup alat AI dan verifikasi manusia secara transparan',
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleAddDisclosure}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-neutral-800 dark:text-[#e5e5e5] bg-white dark:bg-[#0a0a0a] border border-neutral-300 dark:border-[#404040] hover:bg-neutral-100 dark:hover:bg-[#171717] rounded-[6px] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('Log AI Tool', 'Catat Alat AI')}</span>
            </button>
            <button
              type="button"
              disabled={savingAi}
              onClick={async () => {
                setSavingAi(true);
                try {
                  await onSaveAiDisclosures(localDisclosures);
                } finally {
                  setSavingAi(false);
                }
              }}
              className="px-3 py-1.5 text-xs font-medium text-white dark:text-[#171717] bg-[#171717] dark:bg-white hover:bg-neutral-800 dark:hover:bg-neutral-200 rounded-[6px] cursor-pointer"
            >
              {savingAi ? t('Saving...', 'Menyimpan...') : t('Save AI Log', 'Simpan Log AI')}
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {localDisclosures.map((d, idx) => (
            <div key={d.id} className="p-4 border border-neutral-200 dark:border-[#262626] rounded-[8px] bg-neutral-50/40 dark:bg-[#0a0a0a] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 flex-1">
                  <input
                    type="text"
                    placeholder="Tool Name (e.g., Local LLaMA-3)"
                    value={d.tool_name}
                    onChange={(e) =>
                      setLocalDisclosures((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, tool_name: e.target.value } : item,
                        ),
                      )
                    }
                    className={`${inputClass} font-medium`}
                  />
                  <input
                    type="text"
                    placeholder="Model / Version"
                    value={d.model_version}
                    onChange={(e) =>
                      setLocalDisclosures((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, model_version: e.target.value } : item,
                        ),
                      )
                    }
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setLocalDisclosures((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="p-1 text-neutral-400 dark:text-[#737373] hover:text-red-700 dark:hover:text-[#ff6467] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={d.delegation_category}
                  onChange={(e) =>
                    setLocalDisclosures((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, delegation_category: e.target.value } : item,
                      ),
                    )
                  }
                  className={inputClass}
                >
                  {AI_DELEGATION_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <select
                  value={d.gaidet_level}
                  onChange={(e) =>
                    setLocalDisclosures((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, gaidet_level: e.target.value } : item,
                      ),
                    )
                  }
                  className={inputClass}
                >
                  {GAIDET_LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
              </div>

              <input
                type="text"
                placeholder={t('Delegation scope (which sections / tasks)', 'Ruang lingkup delegasi (bagian / tugas)')}
                value={d.scope_note}
                onChange={(e) =>
                  setLocalDisclosures((prev) =>
                    prev.map((item, i) =>
                      i === idx ? { ...item, scope_note: e.target.value } : item,
                    ),
                  )
                }
                className={`${inputClass} w-full`}
              />
              <input
                type="text"
                placeholder={t('Human oversight & verification note', 'Catatan pengawasan & verifikasi manusia')}
                value={d.human_oversight_note}
                onChange={(e) =>
                  setLocalDisclosures((prev) =>
                    prev.map((item, i) =>
                      i === idx ? { ...item, human_oversight_note: e.target.value } : item,
                    ),
                  )
                }
                className={`${inputClass} w-full`}
              />
            </div>
          ))}
        </div>

        {/* Auto-Generated Statement */}
        <div className="mt-4 p-4 bg-[#e6fbf2]/60 dark:bg-[#091f16] border border-[#9be9c6] dark:border-[#083e28] rounded-[8px] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-[#006b40] dark:text-[#75edae]">
              {t('Generated Disclosure Statement', 'Pernyataan Pengungkapan Otomatis')}
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex p-0.5 bg-white/80 dark:bg-[#0a0a0a] border border-neutral-200 dark:border-[#262626] rounded-[6px]">
                <button
                  type="button"
                  onClick={() => setDisclosureLang('en')}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded-[4px] cursor-pointer ${
                    disclosureLang === 'en'
                      ? 'bg-[#171717] text-white dark:bg-[#171717] dark:text-white dark:border dark:border-[#404040]'
                      : 'text-neutral-600 dark:text-[#a1a1a1]'
                  }`}
                >
                  EN (ICMJE)
                </button>
                <button
                  type="button"
                  onClick={() => setDisclosureLang('id')}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded-[4px] cursor-pointer ${
                    disclosureLang === 'id'
                      ? 'bg-[#171717] text-white dark:bg-[#171717] dark:text-white dark:border dark:border-[#404040]'
                      : 'text-neutral-600 dark:text-[#a1a1a1]'
                  }`}
                >
                  ID (DIKTI/BRIN)
                </button>
              </div>
              <button
                type="button"
                onClick={copyStatement}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-neutral-800 dark:text-[#e5e5e5] bg-white dark:bg-[#0a0a0a] border border-neutral-300 dark:border-[#404040] rounded-[6px] cursor-pointer"
              >
                {copiedDisclosure ? (
                  <>
                    <Check className="w-3 h-3 text-[#00a663] dark:text-[#00dc82]" />
                    <span>{t('Copied', 'Tersalin')}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>{t('Copy', 'Salin')}</span>
                  </>
                )}
              </button>
            </div>
          </div>
          <p className="text-xs leading-relaxed text-[#004e2e] dark:text-[#d4d4d4]">{statementText}</p>
        </div>
      </div>
    </div>
  );
};
