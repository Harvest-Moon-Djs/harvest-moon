"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowCounterClockwise, Plus, Trash } from "@phosphor-icons/react/dist/ssr";
import {
  LIMITS,
  MAX_BLOCKS,
  PRESENTATION_PAGE_NAMES,
  PRESENTATION_TEMPLATES,
  photoSrc,
  type PresentationPage,
  type PresentationTemplate,
} from "@/lib/presentation";

type Drafts = Record<PresentationTemplate, PresentationPage[]>;

const fieldClass =
  "w-full border border-line bg-night-2 px-4 py-3 text-paper placeholder:text-muted focus:border-accent focus:outline-none transition-colors";
const labelClass = "mb-2 block text-sm font-semibold";
const headingClass = "text-xl font-bold tracking-tight";
const quietButton =
  "inline-flex h-10 items-center gap-2 px-2 text-sm font-semibold text-muted-2 transition-colors hover:text-paper focus-visible:outline-2 focus-visible:outline-accent";
const MAX_PHOTO_SIDE = 2000;
const TEMPLATE_KEYS = Object.keys(PRESENTATION_TEMPLATES) as PresentationTemplate[];

const defaultPages = (template: PresentationTemplate) => structuredClone(PRESENTATION_TEMPLATES[template].pages);

// Phone photos are often 5-10 MB; re-encode to a 2000px JPEG before uploading.
async function shrinkPhoto(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new Error("No se pudo procesar la foto.");
  return blob;
}

async function errorMessage(response: Response, fallback: string) {
  const data: unknown = await response.json().catch(() => null);
  return data && typeof data === "object" && "error" in data && typeof data.error === "string" ? data.error : fallback;
}

export function PresentationEditor({
  saved,
  sitePhotos,
  canSave,
}: {
  saved: Record<PresentationTemplate, PresentationPage[] | null>;
  sitePhotos: string[];
  canSave: boolean;
}) {
  const [template, setTemplate] = useState<PresentationTemplate>("boda");
  const [drafts, setDrafts] = useState<Drafts>(
    () => Object.fromEntries(TEMPLATE_KEYS.map((key) => [key, saved[key] ?? defaultPages(key)])) as Drafts,
  );
  // What is stored on the server for each template, to tell when there are unsaved changes.
  const [savedJson, setSavedJson] = useState(
    () =>
      Object.fromEntries(
        TEMPLATE_KEYS.map((key) => [key, JSON.stringify(saved[key] ?? defaultPages(key))]),
      ) as Record<PresentationTemplate, string>,
  );
  const [pickerFor, setPickerFor] = useState<number | null>(null);
  const [uploadingPage, setUploadingPage] = useState<number | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pickerRef = useRef<HTMLDialogElement>(null);

  const pages = drafts[template];
  const { cover, pages: templateDefaults } = PRESENTATION_TEMPLATES[template];
  const unsaved = TEMPLATE_KEYS.filter((key) => JSON.stringify(drafts[key]) !== savedJson[key]);
  const isDirty = unsaved.includes(template);

  // Warn before leaving the page with unsaved edits.
  useEffect(() => {
    if (!unsaved.length) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved.length]);

  useEffect(() => {
    if (pickerFor === null) pickerRef.current?.close();
    else pickerRef.current?.showModal();
  }, [pickerFor]);

  function setPages(update: (current: PresentationPage[]) => PresentationPage[]) {
    setNotice("");
    setDrafts((current) => ({ ...current, [template]: update(current[template]) }));
  }

  function updatePage(index: number, change: Partial<PresentationPage>) {
    setPages((current) => current.map((page, i) => (i === index ? { ...page, ...change } : page)));
  }

  function updateBlock(pageIndex: number, blockIndex: number, key: "title" | "text", value: string) {
    setPages((current) =>
      current.map((page, i) =>
        i === pageIndex
          ? { ...page, blocks: page.blocks.map((block, j) => (j === blockIndex ? { ...block, [key]: value } : block)) }
          : page,
      ),
    );
  }

  async function uploadPhoto(index: number, file: File | undefined) {
    if (!file) return;
    setError("");
    setUploadingPage(index);
    try {
      let photo: Blob;
      try {
        photo = await shrinkPhoto(file);
      } catch {
        throw new Error(`No se pudo leer la foto "${file.name}". Prueba con un JPG o PNG.`);
      }
      const body = new FormData();
      body.set("photo", photo, "photo.jpg");
      const response = await fetch("/admin/api/presentacion/foto", { method: "POST", body });
      if (!response.ok) throw new Error(await errorMessage(response, "No se pudo subir la foto."));
      const data = (await response.json()) as { photo: string };
      updatePage(index, { photo: data.photo });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo subir la foto.");
    } finally {
      setUploadingPage(null);
    }
  }

  async function save() {
    setError("");
    setNotice("");
    setIsSaving(true);
    try {
      const response = await fetch("/admin/api/presentacion/guardar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ template, pages }),
      });
      if (!response.ok) throw new Error(await errorMessage(response, "No se pudo guardar."));
      setSavedJson((current) => ({ ...current, [template]: JSON.stringify(pages) }));
      setNotice(`Guardado. La plantilla ${PRESENTATION_TEMPLATES[template].label} aparecerá así la próxima vez.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar.");
    } finally {
      setIsSaving(false);
    }
  }

  async function generatePdf(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsGenerating(true);
    try {
      const response = await fetch("/admin/api/presentacion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ template, pages }),
      });
      if (!response.ok) {
        throw new Error(await errorMessage(response, "No se pudo generar el PDF. Revisa tu sesión e inténtalo de nuevo."));
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `presentacion-${template}-harvest-moon.pdf`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo generar el PDF. Inténtalo de nuevo.");
    } finally {
      setIsGenerating(false);
    }
  }

  function resetTemplate() {
    if (window.confirm(`Se perderán los cambios de ${PRESENTATION_TEMPLATES[template].label} y volverán los textos y fotos originales. ¿Continuar?`)) {
      setPages(() => defaultPages(template));
    }
  }

  // Group the picker by the first folder under /media ("pages", "blog", "artistas"…).
  const photoGroups = Map.groupBy(sitePhotos, (photo) => photo.split("/")[2]);

  return (
    <form onSubmit={generatePdf} className="grid gap-8 [color-scheme:dark]">
      <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <legend className="sr-only">Plantilla</legend>
        <span aria-hidden="true" className="text-sm font-semibold">Plantilla</span>
        <div className="flex">
          {TEMPLATE_KEYS.map((key) => (
            <label
              key={key}
              className={`-ml-px first:ml-0 flex h-11 cursor-pointer items-center border px-5 font-semibold transition-colors has-focus-visible:z-10 has-focus-visible:outline-2 has-focus-visible:outline-accent ${
                key === template ? "z-10 border-accent bg-accent text-night" : "border-line text-muted-2 hover:text-paper"
              }`}
            >
              <input
                type="radio"
                name="template"
                value={key}
                checked={key === template}
                onChange={() => setTemplate(key)}
                className="sr-only"
              />
              {PRESENTATION_TEMPLATES[key].label}
              {unsaved.includes(key) && (
                <span className="ml-2" title="Sin guardar">
                  •<span className="sr-only"> (sin guardar)</span>
                </span>
              )}
            </label>
          ))}
        </div>
        <p className="text-sm text-muted">Cada plantilla tiene sus propios textos y fotos, y se guarda por separado.</p>
      </fieldset>

      {pages.map((page, pageIndex) => {
        const isCover = pageIndex === 0;
        const defaultPhoto = templateDefaults[pageIndex].photo;
        // Preview the photo's shape on the page: full cover, half-page cover band, or header band.
        const aspect = !isCover ? "aspect-[595/240]" : cover === "half" ? "aspect-[595/390]" : "aspect-[595/842]";
        const headingId = `page-title-${pageIndex}`;
        return (
          <section
            key={`${template}-${pageIndex}`}
            className="border border-line bg-night-2/60"
            aria-labelledby={headingId}
          >
            <h2 id={headingId} className={`${headingClass} border-b border-accent/25 bg-accent/10 px-5 py-4 md:px-7`}>
              <span className="text-accent">{PRESENTATION_PAGE_NAMES[pageIndex]}</span>
              {!isCover && page.section.trim() && (
                <span className="font-normal text-muted-2"> · {page.section.trim()}</span>
              )}
            </h2>

            <div className="grid gap-6 p-5 md:grid-cols-[240px_1fr] md:gap-8 md:p-7">
              <div className="md:sticky md:top-24 md:self-start">
                {/* eslint-disable-next-line @next/next/no-img-element -- uploaded photos come from an authenticated route */}
                <img
                  src={photoSrc(page.photo)}
                  alt={`Foto de ${PRESENTATION_PAGE_NAMES[pageIndex].toLowerCase()}`}
                  className={`w-full border border-line object-cover transition-opacity ${aspect} ${uploadingPage === pageIndex ? "opacity-40" : ""}`}
                />
                <div className={`mt-3 grid gap-2 ${canSave ? "grid-cols-2" : ""}`}>
                  {canSave && (
                    <label
                      className={`btn btn-ghost h-10 w-full px-3 text-sm has-focus-visible:outline-2 has-focus-visible:outline-accent ${
                        uploadingPage === null ? "cursor-pointer" : "pointer-events-none opacity-50"
                      }`}
                    >
                      {uploadingPage === pageIndex ? "Subiendo…" : "Subir foto"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        disabled={uploadingPage !== null}
                        onChange={(change) => {
                          void uploadPhoto(pageIndex, change.target.files?.[0]);
                          change.target.value = "";
                        }}
                      />
                    </label>
                  )}
                  <button type="button" onClick={() => setPickerFor(pageIndex)} className="btn btn-ghost h-10 w-full px-3 text-sm">
                    De la web
                  </button>
                </div>
                {page.photo !== defaultPhoto && (
                  <button type="button" onClick={() => updatePage(pageIndex, { photo: defaultPhoto })} className={`${quietButton} mt-1 -ml-2`}>
                    <ArrowCounterClockwise size={16} aria-hidden="true" />
                    Usar foto original
                  </button>
                )}
              </div>

              <div className="grid content-start gap-5">
                <div className="grid gap-5 md:grid-cols-2">
                  {!isCover && (
                    <div>
                      <label htmlFor={`section-${pageIndex}`} className={labelClass}>Banda sobre la foto</label>
                      <input
                        id={`section-${pageIndex}`}
                        value={page.section}
                        maxLength={LIMITS.section}
                        onChange={(change) => updatePage(pageIndex, { section: change.target.value })}
                        className={fieldClass}
                      />
                    </div>
                  )}
                  <div className={isCover ? "md:col-span-2" : ""}>
                    <label htmlFor={`eyebrow-${pageIndex}`} className={labelClass}>
                      Antetítulo <span className="font-normal text-muted">Opcional</span>
                    </label>
                    <input
                      id={`eyebrow-${pageIndex}`}
                      value={page.eyebrow}
                      maxLength={LIMITS.eyebrow}
                      onChange={(change) => updatePage(pageIndex, { eyebrow: change.target.value })}
                      className={fieldClass}
                    />
                  </div>
                </div>

                {page.blocks.map((block, blockIndex) => (
                  <div
                    key={blockIndex}
                    role="group"
                    aria-label={`Bloque ${blockIndex + 1}`}
                    className="grid gap-3 border-t border-line pt-5"
                  >
                    <div>
                      <div className="mb-2 flex items-end justify-between gap-4">
                        <label htmlFor={`title-${pageIndex}-${blockIndex}`} className="text-sm font-semibold">
                          {blockIndex === 0 ? "Título" : "Subtítulo"}
                        </label>
                        {page.blocks.length > 1 && (
                          <button
                            type="button"
                            onClick={() => updatePage(pageIndex, { blocks: page.blocks.filter((_, i) => i !== blockIndex) })}
                            className={`${quietButton} -my-2 -mr-2`}
                          >
                            <Trash size={16} aria-hidden="true" />
                            Quitar bloque
                          </button>
                        )}
                      </div>
                      <input
                        id={`title-${pageIndex}-${blockIndex}`}
                        value={block.title}
                        maxLength={LIMITS.title}
                        onChange={(change) => updateBlock(pageIndex, blockIndex, "title", change.target.value)}
                        className={fieldClass}
                      />
                    </div>
                    <div>
                      <label htmlFor={`text-${pageIndex}-${blockIndex}`} className={labelClass}>
                        Texto <span className="font-normal text-muted">Opcional</span>
                      </label>
                      <textarea
                        id={`text-${pageIndex}-${blockIndex}`}
                        value={block.text}
                        maxLength={LIMITS.text}
                        rows={5}
                        onChange={(change) => updateBlock(pageIndex, blockIndex, "text", change.target.value)}
                        className={`${fieldClass} min-h-28 leading-relaxed [field-sizing:content]`}
                      />
                    </div>
                  </div>
                ))}

                {!isCover && page.blocks.length < MAX_BLOCKS && (
                  <button
                    type="button"
                    onClick={() => updatePage(pageIndex, { blocks: [...page.blocks, { title: "", text: "" }] })}
                    className="flex h-12 w-full items-center justify-center gap-2 border border-dashed border-white/25 text-sm font-semibold text-muted-2 transition-colors hover:border-accent hover:text-paper focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <Plus size={16} weight="bold" aria-hidden="true" />
                    Añadir bloque
                  </button>
                )}
              </div>
            </div>
          </section>
        );
      })}

      {!canSave && (
        <p className="border border-accent/50 bg-night-2 p-5 text-sm leading-relaxed text-muted-2">
          Para guardar cambios y subir fotos, conecta un almacenamiento Vercel Blob privado al proyecto y añade{" "}
          <code className="text-paper">BLOB_READ_WRITE_TOKEN</code> al entorno. Mientras tanto puedes editar, elegir fotos de la web y descargar el PDF.
        </p>
      )}

      <div className="sticky bottom-0 z-10 -mx-5 grid gap-3 border-t border-accent/40 bg-night px-5 py-4 md:mx-0 md:px-0">
        {error && (
          <p role="alert" className="border border-red-400 px-4 py-3 text-sm leading-relaxed text-red-300">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="border border-accent/60 px-4 py-3 text-sm leading-relaxed text-paper">
            {notice}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {canSave && (
              <p className="text-sm text-muted-2">
                {isDirty ? (
                  <span className="font-semibold text-paper">Cambios sin guardar</span>
                ) : (
                  "Todo guardado"
                )}
              </p>
            )}
            <button type="button" onClick={resetTemplate} className={`${quietButton} -ml-2`}>
              <ArrowCounterClockwise size={16} aria-hidden="true" />
              Restaurar originales
            </button>
          </div>
          <div className="grid w-full grid-cols-2 gap-3 sm:flex sm:w-auto">
            {canSave && (
              <button
                type="button"
                onClick={save}
                disabled={isSaving || !isDirty}
                className="btn btn-ghost px-4 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSaving ? "Guardando…" : <>Guardar<span className="hidden sm:inline">&nbsp;cambios</span></>}
              </button>
            )}
            <button
              type="submit"
              disabled={isGenerating}
              className={`btn btn-accent px-4 disabled:cursor-wait disabled:opacity-60 ${canSave ? "" : "col-span-2"}`}
            >
              {isGenerating ? "Generando PDF…" : <>Descargar<span className="hidden sm:inline">&nbsp;presentación</span></>}
            </button>
          </div>
        </div>
      </div>

      <dialog
        ref={pickerRef}
        onClose={() => setPickerFor(null)}
        aria-labelledby="photo-picker-title"
        className="fixed inset-0 m-auto max-h-[85vh] w-[calc(100%-2rem)] max-w-4xl overflow-y-auto border border-line bg-night p-6 text-paper shadow-2xl backdrop:bg-night/80 md:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="photo-picker-title" className="text-xl font-bold tracking-tight">
            Elegir foto de la web{pickerFor !== null && ` · ${PRESENTATION_PAGE_NAMES[pickerFor]}`}
          </h2>
          <button type="button" onClick={() => setPickerFor(null)} className="btn btn-ghost">Cerrar</button>
        </div>
        {pickerFor !== null &&
          [...photoGroups].map(([group, photos]) => (
            <div key={group} className="mt-6">
              <h3 className="text-sm font-semibold capitalize text-muted-2">{group}</h3>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {photos.map((photo) => (
                  <button
                    key={photo}
                    type="button"
                    onClick={() => {
                      updatePage(pickerFor, { photo });
                      setPickerFor(null);
                    }}
                    aria-label={`Usar ${photo.split("/").pop()}`}
                    aria-pressed={pages[pickerFor].photo === photo}
                    className={`relative aspect-[4/3] overflow-hidden border transition-colors hover:border-accent focus-visible:border-accent focus-visible:outline-none ${
                      pages[pickerFor].photo === photo ? "border-2 border-accent" : "border-line"
                    }`}
                  >
                    <Image src={photo} alt="" fill sizes="(min-width: 768px) 200px, 45vw" className="object-cover" />
                  </button>
                ))}
              </div>
            </div>
          ))}
      </dialog>
    </form>
  );
}
