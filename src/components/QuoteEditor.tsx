"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Plus, Trash } from "@phosphor-icons/react/dist/ssr";

type Company = {
  name: string;
  email: string;
  phone: string;
  address: string;
};

type EventDetails = {
  kind: "bodas" | "eventos";
  client: string;
  date: string;
  place: string;
  guests: string;
  schedule: string;
};

type QuoteTier = {
  id: number;
  name: string;
  description: string;
  discount: string;
  discountType: "percent" | "amount";
  lineItems: QuoteLineItem[];
};

type QuoteLineItem = {
  id: number;
  description: string;
  price: string;
  hidden: boolean;
};

const fieldClass =
  "w-full border border-line bg-night-2 px-4 py-3 text-paper placeholder:text-muted focus:border-accent focus:outline-none transition-colors";
const numberClass = `${fieldClass} tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`;
const labelClass = "mb-2 block text-sm font-semibold";
const sectionClass = "border border-line bg-night-2/60 p-5 md:p-7";
const headingClass = "text-xl font-bold tracking-tight";
const iconButton =
  "inline-flex size-10 items-center justify-center text-muted-2 transition-colors hover:text-paper focus-visible:outline-2 focus-visible:outline-accent";
const MAX_TIERS = 12;
const MAX_LINE_ITEMS = 20;
const MAX_LINE_ITEM_PRICE_CENTS = 10_000_000_000;
const currencyFormatter = new Intl.NumberFormat("es-ES", {
  style: "currency",
  currency: "EUR",
});

function priceInCents(value: string) {
  const price = Number(value);
  return Number.isFinite(price) && price >= 0
    ? Math.min(Math.round(price * 100), MAX_LINE_ITEM_PRICE_CENTS)
    : 0;
}

function discountPercent(value: string) {
  const percent = Number(value);
  return Number.isFinite(percent) ? Math.min(Math.max(percent, 0), 100) : 0;
}

function tierDiscount(tier: QuoteTier) {
  return tier.discountType === "percent"
    ? { discountPercent: discountPercent(tier.discount), discountCents: 0 }
    : { discountPercent: 0, discountCents: priceInCents(tier.discount) };
}

// Keep in sync with applyDiscount in src/app/admin/api/presupuesto/route.ts.
function applyDiscount(cents: number, percent: number, discountCents: number) {
  return Math.max(0, Math.round((cents * (100 - percent)) / 100) - discountCents);
}

function tierHasContent(tier: QuoteTier) {
  return Boolean(
    tier.name.trim() || tier.description.trim() || tier.lineItems.some((item) => item.description.trim() || item.price),
  );
}

function tierTotals(tier: QuoteTier) {
  const original = tier.lineItems.reduce((total, item) => total + priceInCents(item.price), 0);
  const { discountPercent, discountCents } = tierDiscount(tier);
  return { original, total: applyDiscount(original, discountPercent, discountCents) };
}

// ponytail: placeholder per-item prices, replace when the real breakdown arrives.
const BASE_TIERS = [
  {
    name: "Pack Básico",
    description: "Todo lo necesario para una fiesta pequeña.",
    lineItems: [
      ["DJ", "400"],
      ["Sonido: 2 altavoces + 1 subwoofer", "350"],
      ["Luces: barra en trípode con 1 efecto óptico + 2 par LED", "175"],
      ["Máquina de humo", "70"],
    ],
  },
  {
    name: "Pack Plus",
    description: "El doble de graves, cabina DJ y más luces.",
    lineItems: [
      ["DJ", "400"],
      ["Cabina de DJ", "80"],
      ["Sonido: 2 altavoces JBL o RCF + 2 subwoofer", "400"],
      ["Luces: 1 barra con 2 efectos ópticos + 4 par LED", "150"],
    ],
  },
  {
    name: "Pack Plus +",
    description: "Todo el evento cubierto y pista con el doble de luces.",
    lineItems: [
      ["DJ", "400"],
      ["Cabina de DJ", "80"],
      ["Sonido: 2 altavoces JBL o RCF + 2 subwoofer", "400"],
      ["Luces: 2 barras con 4 efectos ópticos + 8 par LED", "250"],
      ["Ceremonia: 2 altavoces potenciados + micrófonos inalámbricos", "200"],
    ],
  },
  {
    name: "Pack Plus ++",
    description: "Nuestro pack más espectacular. Robótica y pantalla 64\".",
    lineItems: [
      ["DJ", "400"],
      ["Cabina DJ con pantalla de 64\"", "200"],
      ["Sonido: 2 altavoces JBL o RCF + 2 subwoofer", "400"],
      ["Luces: Truss en arco de 6m con 2 cabezas móviles + 2 cabezales LED", "300"],
      ["Luces robóticas DMX", "200"],
      ["Máquina de humo", "70"],
      ["Ceremonia: 2 altavoces potenciados + micrófono inalámbrico", "180"],
    ],
  },
];

function safeFilename(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

export function QuoteEditor({ company }: { company: Company }) {
  const [event, setEvent] = useState<EventDetails>({
    kind: "bodas",
    client: "",
    date: "",
    place: "",
    guests: "",
    schedule: "",
  });
  const [tiers, setTiers] = useState<QuoteTier[]>([
    { id: 1, name: "", description: "", discount: "", discountType: "percent", lineItems: [{ id: 1, description: "", price: "", hidden: false }] },
  ]);
  const [terms, setTerms] = useState("");
  const [error, setError] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [isTierCopyDialogOpen, setIsTierCopyDialogOpen] = useState(false);
  const nextTierId = useRef(2);
  const nextLineItemId = useRef(2);
  const tierCopyDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = tierCopyDialogRef.current;
    if (!dialog) return;

    if (isTierCopyDialogOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isTierCopyDialogOpen && dialog.open) {
      dialog.close();
    }
  }, [isTierCopyDialogOpen]);

  function updateEvent<Key extends keyof EventDetails>(key: Key, value: EventDetails[Key]) {
    setEvent((current) => ({ ...current, [key]: value }));
  }

  function updateTier<Key extends keyof Omit<QuoteTier, "id" | "lineItems">>(
    id: number,
    key: Key,
    value: QuoteTier[Key],
  ) {
    setTiers((current) =>
      current.map((tier) => (tier.id === id ? { ...tier, [key]: value } : tier)),
    );
  }

  function updateLineItem<Key extends keyof Omit<QuoteLineItem, "id">>(
    tierId: number,
    lineItemId: number,
    key: Key,
    value: QuoteLineItem[Key],
  ) {
    setTiers((current) =>
      current.map((tier) =>
        tier.id === tierId
          ? {
              ...tier,
              lineItems: tier.lineItems.map((item) =>
                item.id === lineItemId ? { ...item, [key]: value } : item,
              ),
            }
          : tier,
      ),
    );
  }

  function addLineItem(tierId: number) {
    setTiers((current) =>
      current.map((tier) =>
        tier.id === tierId && tier.lineItems.length < MAX_LINE_ITEMS
          ? {
              ...tier,
              lineItems: [
                ...tier.lineItems,
                { id: nextLineItemId.current++, description: "", price: "", hidden: false },
              ],
            }
          : tier,
      ),
    );
  }

  function removeLineItem(tierId: number, lineItemId: number) {
    setTiers((current) =>
      current.map((tier) =>
        tier.id === tierId && tier.lineItems.length > 1
          ? { ...tier, lineItems: tier.lineItems.filter((item) => item.id !== lineItemId) }
          : tier,
      ),
    );
  }

  function requestAddTier() {
    if (tiers.length >= MAX_TIERS) return;
    setIsTierCopyDialogOpen(true);
  }

  function addTier(copyPrevious: boolean) {
    if (tiers.length >= MAX_TIERS) return;

    const previousTier = tiers.at(-1);
    const lineItems =
      copyPrevious && previousTier
        ? previousTier.lineItems.map((item) => ({
            ...item,
            id: nextLineItemId.current++,
          }))
        : [{ id: nextLineItemId.current++, description: "", price: "", hidden: false }];

    setTiers((current) => [
      ...current,
      { id: nextTierId.current++, name: "", description: "", discount: "", discountType: "percent", lineItems },
    ]);
    setIsTierCopyDialogOpen(false);
  }

  function fillBase() {
    if (
      tiers.some(tierHasContent) &&
      !window.confirm("Se reemplazarán las opciones actuales por los 4 packs base. ¿Continuar?")
    ) {
      return;
    }
    setTiers(
      BASE_TIERS.map((tier) => ({
        id: nextTierId.current++,
        name: tier.name,
        description: tier.description,
        discount: "",
        discountType: "percent",
        lineItems: tier.lineItems.map(([description, price]) => ({
          id: nextLineItemId.current++,
          description,
          price,
          hidden: false,
        })),
      })),
    );
  }

  function removeTier(id: number) {
    const tier = tiers.find((candidate) => candidate.id === id);
    if (tier && tierHasContent(tier) && !window.confirm(`¿Eliminar «${tier.name.trim() || "esta opción"}» y sus conceptos?`)) {
      return;
    }
    setTiers((current) => current.filter((tier) => tier.id !== id));
  }

  async function generatePdf(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    setError("");
    setIsGenerating(true);

    try {
      const response = await fetch("/admin/api/presupuesto", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...event,
          guests: Number(event.guests),
          tiers: tiers.map((tier) => ({
            name: tier.name,
            description: tier.description,
            ...tierDiscount(tier),
            lineItems: tier.lineItems.map((item) => ({
              description: item.description,
              priceCents: priceInCents(item.price),
              hidden: item.hidden,
            })),
          })),
          terms,
        }),
      });

      if (!response.ok) {
        const responseText = await response.text();
        let message = "No se pudo generar el PDF. Revisa los datos e inténtalo de nuevo.";
        try {
          const responseData: unknown = JSON.parse(responseText);
          if (
            typeof responseData === "object" &&
            responseData !== null &&
            "error" in responseData &&
            typeof responseData.error === "string"
          ) {
            message = responseData.error;
          }
        } catch {
          message = "No se pudo generar el PDF. Revisa tu sesión e inténtalo de nuevo.";
        }
        throw new Error(message);
      }

      const pdf = await response.blob();
      if (pdf.size === 0) throw new Error("El PDF generado está vacío. Inténtalo de nuevo.");

      const url = URL.createObjectURL(pdf);
      const link = document.createElement("a");
      const filename = safeFilename(event.client);
      link.href = url;
      link.download = `presupuesto${filename ? `-${filename}` : ""}.pdf`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "No se pudo generar el PDF. Inténtalo de nuevo.",
      );
    } finally {
      setIsGenerating(false);
    }
  }

  const previousTier = tiers.at(-1);
  const previousTierName = previousTier?.name.trim() || `Opción ${tiers.length}`;
  const previousTierItemCount = previousTier?.lineItems.length ?? 0;

  return (
    <form onSubmit={generatePdf} className="grid gap-8 [color-scheme:dark]">
      <section className={sectionClass} aria-labelledby="quote-event-title">
        <h2 id="quote-event-title" className={headingClass}>Evento</h2>
        <div className="mt-6 grid gap-5 md:grid-cols-2">
          <div>
            <label htmlFor="quote-kind" className={labelClass}>Tipo de evento</label>
            <select
              id="quote-kind"
              value={event.kind}
              onChange={(change) => updateEvent("kind", change.target.value as EventDetails["kind"])}
              className={fieldClass}
            >
              <option value="bodas">Bodas</option>
              <option value="eventos">Eventos</option>
            </select>
          </div>
          <div>
            <label htmlFor="quote-client" className={labelClass}>Cliente</label>
            <input
              id="quote-client"
              value={event.client}
              onChange={(change) => updateEvent("client", change.target.value)}
              autoComplete="name"
              placeholder="Nombre de la pareja o empresa"
              maxLength={150}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="quote-date" className={labelClass}>Fecha del evento</label>
            <input
              id="quote-date"
              type="date"
              value={event.date}
              onChange={(change) => updateEvent("date", change.target.value)}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="quote-place" className={labelClass}>Lugar</label>
            <input
              id="quote-place"
              value={event.place}
              onChange={(change) => updateEvent("place", change.target.value)}
              placeholder="Finca, salón o ciudad"
              maxLength={200}
              className={fieldClass}
            />
          </div>
          <div>
            <label htmlFor="quote-guests" className={labelClass}>Cantidad de invitados</label>
            <input
              id="quote-guests"
              type="number"
              min={1}
              max={100000}
              step={1}
              value={event.guests}
              onChange={(change) => updateEvent("guests", change.target.value)}
              placeholder="Por ejemplo, 120"
              className={numberClass}
            />
          </div>
          <div>
            <label htmlFor="quote-schedule" className={labelClass}>Horario</label>
            <input
              id="quote-schedule"
              value={event.schedule}
              onChange={(change) => updateEvent("schedule", change.target.value)}
              placeholder="Por ejemplo, 20:00–02:00"
              maxLength={100}
              className={fieldClass}
            />
          </div>
        </div>
      </section>

      <section aria-labelledby="quote-tiers-title">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-[62ch]">
            <h2 id="quote-tiers-title" className={headingClass}>
              Opciones <span className="ml-1 text-base font-normal text-muted tabular-nums">{tiers.length} / {MAX_TIERS}</span>
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-2">
              El PDF muestra los conceptos visibles y el total de cada opción, nunca los precios individuales. Los
              conceptos ocultos siguen sumando al total.
            </p>
          </div>
          <button type="button" onClick={fillBase} className="btn btn-ghost h-10 px-4 text-sm">
            Rellenar con base
          </button>
        </div>

        <div className="mt-6 grid gap-5">
          {tiers.map((tier, index) => {
            const { original, total } = tierTotals(tier);
            const tierLabel = tier.name.trim() || `Opción ${index + 1}`;
            return (
              <div
                key={tier.id}
                role="group"
                aria-labelledby={`tier-title-${tier.id}`}
                className="border border-line bg-night-2/60"
              >
                <div className="flex items-center justify-between gap-4 border-b border-accent/25 bg-accent/10 py-3 pl-5 pr-3 md:pl-7">
                  <h3 id={`tier-title-${tier.id}`} className="truncate text-lg font-bold">
                    <span className="text-accent tabular-nums">{index + 1}.</span> {tierLabel}
                  </h3>
                  {tiers.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeTier(tier.id)}
                      className="inline-flex h-10 items-center gap-2 px-3 text-sm font-semibold text-muted-2 transition-colors hover:text-paper focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <Trash size={16} aria-hidden="true" />
                      Eliminar opción
                    </button>
                  )}
                </div>

                <div className="grid gap-6 p-5 md:p-7">
                  <div className="grid gap-5 md:grid-cols-[2fr_3fr]">
                    <div>
                      <label htmlFor={`tier-name-${tier.id}`} className={labelClass}>Nombre</label>
                      <input
                        id={`tier-name-${tier.id}`}
                        value={tier.name}
                        onChange={(change) => updateTier(tier.id, "name", change.target.value)}
                        placeholder="Por ejemplo, Pack Básico"
                        maxLength={70}
                        className={fieldClass}
                      />
                    </div>
                    <div>
                      <label htmlFor={`tier-description-${tier.id}`} className={labelClass}>Descripción</label>
                      <input
                        id={`tier-description-${tier.id}`}
                        value={tier.description}
                        onChange={(change) => updateTier(tier.id, "description", change.target.value)}
                        placeholder="Por ejemplo, Todo lo necesario para una fiesta pequeña."
                        maxLength={200}
                        className={fieldClass}
                      />
                    </div>
                  </div>

                  <div>
                    <div
                      aria-hidden="true"
                      className="mb-2 hidden gap-3 text-sm font-semibold md:grid md:grid-cols-[1fr_9.5rem_auto_2.5rem]"
                    >
                      <span>Concepto</span>
                      <span>Precio</span>
                      <span className="w-34" />
                      <span />
                    </div>
                    <p className="mb-2 text-sm font-semibold md:hidden">Conceptos</p>
                    <div className="grid gap-4 md:gap-2">
                      {tier.lineItems.map((item, lineIndex) => (
                        <div
                          key={item.id}
                          className={`grid grid-cols-[1fr_auto_auto] items-center gap-2 md:grid-cols-[1fr_9.5rem_auto_2.5rem] md:gap-3 ${
                            item.hidden ? "opacity-60" : ""
                          }`}
                        >
                          <div className="col-span-3 md:col-span-1">
                            <label htmlFor={`tier-item-description-${item.id}`} className="sr-only">
                              Concepto {lineIndex + 1} de {tierLabel}
                            </label>
                            <input
                              id={`tier-item-description-${item.id}`}
                              value={item.description}
                              onChange={(change) =>
                                updateLineItem(tier.id, item.id, "description", change.target.value)
                              }
                              placeholder="Por ejemplo, DJ"
                              maxLength={200}
                              className={fieldClass}
                            />
                          </div>
                          <div className="relative">
                            <label htmlFor={`tier-item-price-${item.id}`} className="sr-only">
                              Precio en euros del concepto {lineIndex + 1} de {tierLabel}
                            </label>
                            <input
                              id={`tier-item-price-${item.id}`}
                              type="number"
                              min={0}
                              max={MAX_LINE_ITEM_PRICE_CENTS / 100}
                              step="0.01"
                              inputMode="decimal"
                              value={item.price}
                              onChange={(change) =>
                                updateLineItem(tier.id, item.id, "price", change.target.value)
                              }
                              placeholder="0"
                              className={`${numberClass} pr-9 text-right`}
                            />
                            <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-muted">
                              €
                            </span>
                          </div>
                          <label
                            htmlFor={`tier-item-hidden-${item.id}`}
                            className="flex h-12 cursor-pointer items-center gap-2 px-1 text-sm text-muted-2 hover:text-paper md:w-34"
                          >
                            <input
                              id={`tier-item-hidden-${item.id}`}
                              type="checkbox"
                              checked={item.hidden}
                              onChange={(change) =>
                                updateLineItem(tier.id, item.id, "hidden", change.target.checked)
                              }
                              className="size-4 accent-accent"
                            />
                            <span>Ocultar<span className="hidden md:inline"> en PDF</span></span>
                          </label>
                          {tier.lineItems.length > 1 ? (
                            <button
                              type="button"
                              onClick={() => removeLineItem(tier.id, item.id)}
                              className={`${iconButton} justify-self-end`}
                              aria-label={`Eliminar concepto ${lineIndex + 1} de ${tierLabel}`}
                              title="Eliminar concepto"
                            >
                              <Trash size={18} aria-hidden="true" />
                            </button>
                          ) : (
                            <span aria-hidden="true" className="hidden md:block" />
                          )}
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => addLineItem(tier.id)}
                      disabled={tier.lineItems.length >= MAX_LINE_ITEMS}
                      className="mt-3 inline-flex h-10 items-center gap-2 text-sm font-semibold text-accent transition-colors hover:text-paper focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:text-muted"
                    >
                      <Plus size={16} weight="bold" aria-hidden="true" />
                      {tier.lineItems.length >= MAX_LINE_ITEMS
                        ? `Máximo ${MAX_LINE_ITEMS} conceptos`
                        : "Añadir concepto"}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-end justify-between gap-4 border-t border-line pt-5">
                    <div>
                      <label htmlFor={`tier-discount-${tier.id}`} className={labelClass}>
                        Descuento sobre el total
                      </label>
                      <div className="flex">
                        <div className="w-20 shrink-0">
                          <input
                            id={`tier-discount-${tier.id}`}
                            type="number"
                            min={0}
                            max={tier.discountType === "percent" ? 100 : MAX_LINE_ITEM_PRICE_CENTS / 100}
                            step="0.01"
                            inputMode="decimal"
                            value={tier.discount}
                            onChange={(change) => updateTier(tier.id, "discount", change.target.value)}
                            placeholder="0"
                            className={numberClass}
                          />
                        </div>
                        <div role="group" aria-label={`Tipo de descuento de ${tierLabel}`} className="flex">
                          {(["percent", "amount"] as const).map((type) => (
                            <button
                              key={type}
                              type="button"
                              aria-pressed={tier.discountType === type && Number(tier.discount) > 0}
                              onClick={() => updateTier(tier.id, "discountType", type)}
                              className="-ml-px w-12 border border-line font-semibold text-muted-2 transition-colors hover:text-paper focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-accent aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-night"
                            >
                              {type === "percent" ? "%" : "€"}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="text-right" aria-live="polite">
                      <p className="text-sm text-muted-2">Total de la opción</p>
                      <p className="mt-1 text-2xl font-bold tracking-tight text-accent tabular-nums">
                        {total < original && (
                          <s className="mr-3 text-base font-normal text-muted">
                            {currencyFormatter.format(original / 100)}
                          </s>
                        )}
                        {currencyFormatter.format(total / 100)}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={requestAddTier}
          disabled={tiers.length >= MAX_TIERS}
          className="mt-5 flex h-14 w-full items-center justify-center gap-2 border border-dashed border-white/25 font-semibold text-muted-2 transition-colors hover:border-accent hover:text-paper focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus size={18} weight="bold" aria-hidden="true" />
          {tiers.length >= MAX_TIERS ? `Máximo ${MAX_TIERS} opciones` : "Añadir opción"}
        </button>
      </section>

      <dialog
        ref={tierCopyDialogRef}
        onClose={() => setIsTierCopyDialogOpen(false)}
        aria-labelledby="tier-copy-title"
        aria-describedby="tier-copy-description"
        className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-lg border border-line bg-night p-6 text-paper shadow-2xl backdrop:bg-night/80 md:p-8"
      >
        <h2 id="tier-copy-title" className="text-xl font-bold tracking-tight">
          ¿Querés incluir el tier anterior?
        </h2>
        <p id="tier-copy-description" className="mt-3 text-sm leading-relaxed text-muted-2">
          {previousTierItemCount}{" "}
          {previousTierItemCount === 1 ? "concepto" : "conceptos"} de {previousTierName} se
          copiarán con sus precios y ajustes de «Ocultar». El nombre del nuevo tier quedará en
          blanco y podrás editarlo todo.
        </p>
        <div className="mt-7 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={() => setIsTierCopyDialogOpen(false)}
            className="btn btn-ghost focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => addTier(false)}
            className="btn btn-ghost focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            No, empezar vacío
          </button>
          <button
            type="button"
            onClick={() => addTier(true)}
            className="btn btn-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Sí, incluirlo
          </button>
        </div>
      </dialog>

      <section className={sectionClass} aria-labelledby="quote-terms-title">
        <h2 id="quote-terms-title" className={headingClass}>
          Condiciones <span className="ml-1 text-base font-normal text-muted">Opcional</span>
        </h2>
        <label htmlFor="quote-terms" className={`${labelClass} mt-5`}>
          Validez, forma de pago, desplazamiento u otras condiciones
        </label>
        <textarea
          id="quote-terms"
          value={terms}
          onChange={(change) => setTerms(change.target.value)}
          placeholder={"Validez de la propuesta: 15 días\nForma de pago: a concretar\nDesplazamiento: incluido en Barcelona"}
          rows={4}
          maxLength={4000}
          className={`${fieldClass} min-h-32 [field-sizing:content]`}
        />
        <p className="mt-5 text-xs leading-relaxed text-muted">
          Al final del PDF se incluyen los datos de empresa: {company.name} · {company.address} · {company.email} ·{" "}
          {company.phone}. Los precios se muestran en EUR tal como los indiques, sin desglose de IVA.
        </p>
      </section>

      <div className="sticky bottom-0 z-10 -mx-5 grid gap-3 border-t border-accent/40 bg-night px-5 py-4 md:mx-0 md:px-0">
        {error && (
          <p role="alert" className="border border-red-400 px-4 py-3 text-sm leading-relaxed text-red-300">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-muted-2">
            {event.client.trim() ? <span className="font-semibold text-paper">{event.client.trim()}</span> : "Sin cliente"}
            {" · "}
            {tiers.length} {tiers.length === 1 ? "opción" : "opciones"}
          </p>
          <button type="submit" disabled={isGenerating} className="btn btn-accent disabled:cursor-wait disabled:opacity-60">
            {isGenerating ? "Generando PDF…" : "Generar y descargar PDF"}
          </button>
        </div>
      </div>
    </form>
  );
}
