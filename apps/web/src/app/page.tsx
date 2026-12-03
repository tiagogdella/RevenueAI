'use client';

import { useCallback, useEffect, useState } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:55102';

type Item = {
  id: number;
  quantity: number;
  unitPrice: string;
  product: { code: string; name: string; unit: string };
  lot: { code: string; balance: number } | null;
};

type Draft = {
  id: number;
  originalText: string;
  questions: string[];
  customer: { name: string } | null;
  items: Item[];
};

type Notice = { kind: 'success' | 'warning'; lines: string[]; danfeUrl?: string; xmlUrl?: string };
type Result = { ok: boolean; lines: string[] };

// Portuguese message for each API status; the API's own detail goes below it (BR-29)
const STATUS_MESSAGES: Record<number, string> = {
  400: 'Texto inválido: escreva o pedido com pelo menos 3 letras.',
  404: 'Pedido não encontrado.',
  409: 'Não foi possível aprovar: o pedido já foi aprovado ou o lote não tem mais saldo.',
  422: 'Pedido incompleto: confira cliente, itens e lote antes de aprovar.',
  502: 'A IA não conseguiu ler o pedido agora. Tente de novo em instantes.',
};
const OFFLINE = 'Não foi possível falar com a API. Ela está rodando?';

async function errorLines(res: Response): Promise<string[]> {
  const body = await res.json().catch(() => ({}));
  const detail = Array.isArray(body.message) ? body.message.join(' ') : body.message;
  return [STATUS_MESSAGES[res.status] ?? `Erro ${res.status} na API.`, ...(detail ? [`Detalhe: ${detail}`] : [])];
}

type DraftsResult = { drafts: Draft[] } | { error: string[] };

async function fetchDrafts(): Promise<DraftsResult> {
  try {
    const res = await fetch(`${API}/orders/drafts`);
    return res.ok ? { drafts: await res.json() } : { error: await errorLines(res) };
  } catch {
    return { error: [OFFLINE] };
  }
}

const brl = (value: string | number) => Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export default function ApprovalPage() {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [text, setText] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);

  const showDrafts = useCallback((result: DraftsResult) => {
    if ('drafts' in result) setDrafts(result.drafts);
    else setNotice({ kind: 'warning', lines: result.error });
  }, []);

  // Load the drafts when the page opens
  useEffect(() => {
    let ignore = false; // drops a late answer if the page closed meanwhile
    void fetchDrafts().then((result) => {
      if (!ignore) showDrafts(result);
    });
    return () => {
      ignore = true;
    };
  }, [showDrafts]);

  async function reloadDrafts() {
    showDrafts(await fetchDrafts());
  }

  // One message → one draft. The AI's questions always come back to the screen (BR-29).
  async function sendOrder(message: string, channel: 'TEXT' | 'SPREADSHEET'): Promise<Result> {
    try {
      const res = await fetch(`${API}/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: message, channel }),
      });
      if (!res.ok) return { ok: false, lines: await errorLines(res) };
      const draft: Draft = await res.json();
      return { ok: true, lines: draft.questions };
    } catch {
      return { ok: false, lines: [OFFLINE] };
    }
  }

  async function readOrder() {
    setBusy(true);
    const result = await sendOrder(text, 'TEXT');
    if (result.ok) setText('');
    setNotice(
      result.lines.length > 0 ? { kind: 'warning', lines: result.lines } : { kind: 'success', lines: ['Rascunho criado.'] },
    );
    await reloadDrafts();
    setBusy(false);
  }

  // BR-30: a header row, then one "customer;message" per line
  async function uploadSpreadsheet(file: File) {
    setBusy(true);
    const rows = (await file.text()).split(/\r?\n/).slice(1).filter((row) => row.trim());
    const lines: string[] = [];
    for (const [index, row] of rows.entries()) {
      const result = await sendOrder(row.replace(';', ': '), 'SPREADSHEET');
      lines.push(...result.lines.map((line) => `Linha ${index + 2}: ${line}`));
    }
    setNotice(
      lines.length > 0
        ? { kind: 'warning', lines }
        : { kind: 'success', lines: [`${rows.length} rascunho(s) criado(s) da planilha.`] },
    );
    await reloadDrafts();
    setBusy(false);
  }

  async function approve(id: number) {
    setBusy(true);
    try {
      const res = await fetch(`${API}/orders/${id}/approve`, { method: 'POST' });
      if (res.ok) {
        const invoice: { id: number; number: number } = await res.json();
        setNotice({
          kind: 'success',
          lines: [`Nota ${invoice.number} emitida.`],
          danfeUrl: `${API}/invoices/${invoice.id}/danfe`,
          xmlUrl: `${API}/invoices/${invoice.id}/xml`,
        });
      } else {
        setNotice({ kind: 'warning', lines: await errorLines(res) });
      }
    } catch {
      setNotice({ kind: 'warning', lines: [OFFLINE] });
    }
    await reloadDrafts();
    setBusy(false);
  }

  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 p-6">
      <header>
        <h1 className="text-2xl font-semibold">RevenueAI · Faturamento</h1>
        <p className="text-sm text-zinc-600">
          Cole o pedido do cliente ou suba uma planilha. Confira cada rascunho antes de aprovar.
        </p>
      </header>

      <section className="space-y-3 rounded-lg border border-zinc-200 bg-white p-4">
        <label htmlFor="order-text" className="block text-sm font-medium">
          Mensagem do cliente
        </label>
        <textarea
          id="order-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          placeholder="manda 40 fardos de 30 pro mercado do Zé, mesmo preço"
          className="w-full rounded border border-zinc-300 p-2"
        />
        <div className="flex flex-wrap items-center gap-4">
          <button
            onClick={readOrder}
            disabled={busy || text.trim().length < 3}
            className="rounded bg-blue-600 px-4 py-2 font-medium text-white disabled:opacity-50"
          >
            {busy ? 'Aguarde…' : 'Ler pedido'}
          </button>
          <label className="flex items-center gap-2 text-sm font-medium">
            Ou suba uma planilha (.csv):
            <input
              type="file"
              accept=".csv"
              disabled={busy}
              className="text-sm font-normal text-zinc-600 file:mr-3 file:cursor-pointer file:rounded file:border-0 file:bg-zinc-800 file:px-4 file:py-2 file:font-medium file:text-white file:hover:bg-zinc-700 disabled:opacity-50"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = ''; // lets the same file be uploaded again
                if (file) void uploadSpreadsheet(file);
              }}
            />
          </label>
        </div>
      </section>

      {notice && (
        <div
          role="status"
          className={
            notice.kind === 'warning'
              ? 'space-y-1 rounded border border-yellow-300 bg-yellow-50 p-3 text-yellow-900'
              : 'space-y-1 rounded border border-green-300 bg-green-50 p-3 text-green-900'
          }
        >
          {notice.lines.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
          {notice.danfeUrl && (
            <a href={notice.danfeUrl} target="_blank" rel="noreferrer" className="font-medium underline">
              Abrir DANFE
            </a>
          )}
          {notice.xmlUrl && (
            <a href={notice.xmlUrl} className="ml-4 font-medium underline">
              Baixar XML
            </a>
          )}
        </div>
      )}

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Rascunhos para conferir ({drafts.length})</h2>
        {drafts.length === 0 && <p className="text-sm text-zinc-600">Nenhum rascunho esperando aprovação.</p>}
        {drafts.map((draft) => (
          <DraftCard key={draft.id} draft={draft} busy={busy} onApprove={approve} />
        ))}
      </section>
    </main>
  );
}

function DraftCard({ draft, busy, onApprove }: { draft: Draft; busy: boolean; onApprove: (id: number) => void }) {
  return (
    <article className="grid gap-4 rounded-lg border border-zinc-200 bg-white p-4 md:grid-cols-2">
      {/* BR-27: what the customer wrote, next to what the AI understood */}
      <div>
        <h3 className="text-xs font-semibold uppercase text-zinc-500">Pedido #{draft.id} · o que o cliente escreveu</h3>
        <blockquote className="mt-1 whitespace-pre-wrap rounded bg-zinc-100 p-3">{draft.originalText}</blockquote>
      </div>

      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase text-zinc-500">O que a IA entendeu</h3>
        <p>
          <span className="text-zinc-500">Cliente: </span>
          {draft.customer?.name ?? <strong className="text-red-700">não identificado</strong>}
        </p>

        <ul className="space-y-1 text-sm">
          {draft.items.map((item) => (
            <li key={item.id}>
              {item.quantity} {item.product.unit} · {item.product.name} · {brl(item.unitPrice)}/{item.product.unit}
              <br />
              <span className="text-zinc-500">Lote: </span>
              {item.lot ? (
                `${item.lot.code} (saldo ${item.lot.balance})`
              ) : (
                <strong className="text-red-700">sem lote com saldo</strong>
              )}
            </li>
          ))}
        </ul>

        {draft.questions.length > 0 && (
          <ul className="space-y-1 rounded border border-yellow-300 bg-yellow-50 p-2 text-sm text-yellow-900">
            {draft.questions.map((question, i) => (
              <li key={i}>⚠ {question}</li>
            ))}
          </ul>
        )}

        {/* BR-28, BR-34: no customer, no preview and no approval */}
        <div className="flex flex-wrap gap-2">
          <a
            href={draft.customer ? `${API}/orders/${draft.id}/preview-danfe` : undefined}
            target="_blank"
            rel="noreferrer"
            aria-disabled={!draft.customer}
            className={`rounded border border-zinc-300 px-4 py-2 font-medium ${
              draft.customer ? 'hover:bg-zinc-100' : 'pointer-events-none opacity-50'
            }`}
          >
            Ver prévia da NF-e
          </a>
          <button
            onClick={() => onApprove(draft.id)}
            disabled={busy || !draft.customer}
            title={draft.customer ? undefined : 'Identifique o cliente antes de aprovar'}
            className="rounded bg-green-700 px-4 py-2 font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            Aprovar e emitir NF-e
          </button>
        </div>
      </div>
    </article>
  );
}