import { Copy, FileText, FolderPlus, Image as ImageIcon, Trash2, Video, Wand2 } from "lucide-react";
import { Button, Dropdown, Modal, Popconfirm, Space, Tag, Tooltip } from "antd";
import { useTranslation } from "react-i18next";

import { MY_PROMPTS_SOURCE_ID } from "@/services/api/prompt-source-presets";
import { formatPromptDate, type Prompt } from "@/services/api/prompts";
import { facetLabel, HIDDEN_TAGS, tagHint } from "@/lib/prompts/cinema-glossary";

export function PromptDetailDialog({ prompt, onClose, onCopy, onSaveAsset, onUse, onDelete }: { prompt: Prompt | null; onClose: () => void; onCopy: (prompt: string) => void; onSaveAsset?: (prompt: Prompt) => void; onUse?: (prompt: Prompt, type: "image" | "video") => void; onDelete?: (prompt: Prompt) => void }) {
    const { i18n, t } = useTranslation();

    return (
        <Modal title={prompt?.title} open={Boolean(prompt)} onCancel={onClose} footer={null} width={720} centered styles={{ body: { height: "calc(85vh - 55px)", overflow: "hidden" } }}>
            {prompt ? (
                <div className="flex h-full min-h-0 flex-col">
                    <div className="shrink-0 space-y-3 pb-4">
                        {prompt.coverUrl ? <img src={prompt.coverUrl} alt={prompt.title} className="h-48 w-full rounded-lg object-cover sm:h-56" /> : <div className="grid h-48 w-full place-items-center rounded-lg bg-stone-100 text-stone-400 dark:bg-stone-900 dark:text-stone-600 sm:h-56"><FileText className="size-9" /></div>}
                        {prompt.referenceImageUrls.length > 1 ? <div className="grid grid-cols-6 gap-2">{prompt.referenceImageUrls.filter((url) => url !== prompt.coverUrl).slice(0, 6).map((url) => <img key={url} src={url} alt="" className="aspect-square w-full rounded-md object-cover" loading="lazy" />)}</div> : null}
                    </div>
                    <div className="min-h-0 min-w-0 flex-1 overflow-y-auto border-y border-stone-200 py-4 pr-2 dark:border-stone-800">
                        <div className="flex flex-wrap items-center gap-1.5">
                            {prompt.description ? <span className="rounded-full bg-[var(--brand)] px-2 py-0.5 text-[11px] font-medium text-[color:var(--brand-foreground)]">{facetLabel(prompt.description, i18n.resolvedLanguage)}</span> : null}
                            {prompt.tags.filter((tag) => !HIDDEN_TAGS.has(tag) && tag !== prompt.description).map((tag) => (
                                <Tooltip key={tag} title={tagHint(tag, i18n.resolvedLanguage) || undefined}>
                                    <Tag className="m-0">{tag}</Tag>
                                </Tooltip>
                            ))}
                        </div>
                        {prompt.preview ? <pre className="mt-4 whitespace-pre-wrap rounded-lg bg-stone-100 p-3 text-xs leading-5 text-stone-600 dark:bg-stone-900 dark:text-stone-300">{prompt.preview}</pre> : null}
                        <div className="mt-4 rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-stone-900/60">
                            <div className="mb-1 flex items-center justify-between text-[11px] uppercase tracking-wide text-stone-400">
                                <span>{t("prompts.promptLabel")}</span>
                                <Button type="link" size="small" className="!h-auto !p-0" icon={<Copy className="size-3" />} onClick={() => onCopy(prompt.prompt)}>
                                    {t("common.copy")}
                                </Button>
                            </div>
                            <p className="whitespace-pre-wrap text-sm leading-6 text-stone-800 dark:text-stone-200">{prompt.prompt}</p>
                        </div>
                        {prompt.sourceId !== "utopia-cinema" && (prompt.createdAt || prompt.updatedAt) ? <div className="mt-4 text-xs text-stone-500 dark:text-stone-400">{prompt.createdAt ? t("common.created", { date: formatPromptDate(prompt.createdAt, i18n.resolvedLanguage) }) : null}{prompt.createdAt && prompt.updatedAt ? " · " : null}{prompt.updatedAt ? t("common.updated", { date: formatPromptDate(prompt.updatedAt, i18n.resolvedLanguage) }) : null}</div> : null}
                    </div>
                    <div className="shrink-0 pt-4">
                        <Space wrap>
                            {onUse ? (
                                <Dropdown trigger={["click"]} menu={{ items: [{ key: "image", icon: <ImageIcon className="size-4" />, label: t("prompts.useAsImage"), onClick: () => onUse(prompt, "image") }, { key: "video", icon: <Video className="size-4" />, label: t("prompts.useAsVideo"), onClick: () => onUse(prompt, "video") }] }}>
                                    <Button type="primary" icon={<Wand2 className="size-4" />}>
                                        {t("prompts.useInCanvas")}
                                    </Button>
                                </Dropdown>
                            ) : null}
                            <Button type={onUse ? "default" : "primary"} icon={<Copy className="size-4" />} onClick={() => onCopy(prompt.prompt)}>
                                {t("common.copyPrompt")}
                            </Button>
                            {onSaveAsset ? (
                                <Button icon={<FolderPlus className="size-4" />} onClick={() => onSaveAsset(prompt)}>
                                    {t("common.addToAssets")}
                                </Button>
                            ) : null}
                            {onDelete && prompt.sourceId === MY_PROMPTS_SOURCE_ID ? (
                                <Popconfirm title={t("prompts.deleteMineConfirm")} okText={t("common.delete")} cancelText={t("common.cancel")} okButtonProps={{ danger: true }} onConfirm={() => onDelete(prompt)}>
                                    <Button danger icon={<Trash2 className="size-4" />}>
                                        {t("common.delete")}
                                    </Button>
                                </Popconfirm>
                            ) : null}
                        </Space>
                    </div>
                </div>
            ) : null}
        </Modal>
    );
}
