import { AccountRepository } from '../db/AccountRepository';
import { CategoryRepository } from '../db/CategoryRepository';
import { LedgerRepository } from '../db/LedgerRepository';
import type { CreateTransactionInput, SqlDatabase, UpdateTransactionInput } from '../db/types';
import { getOptionalExpoModule } from './optionalNative';

export const PC_EDIT_DEFAULT_PORT = 8888;

export interface PcEditHttpResponse {
  status: number;
  contentType: string;
  body: string;
}

export function renderPcEditHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>MoneyBook · PC Edit</title>
  <style>
    :root { --bg:#F4F1EA; --surface:#FFFFFF; --ink:#121212; --inc:#C6F135; --exp:#FF5E5B; --cta:#FFD100; }
    * { box-sizing:border-box; }
    body { margin:0; padding:24px; background:var(--bg); color:var(--ink); font-family: ui-sans-serif, system-ui, sans-serif; }
    .card { background:var(--surface); border:3px solid var(--ink); box-shadow:4px 4px 0 var(--ink); padding:16px; margin-bottom:20px; border-radius:6px; }
    h1 { margin:0 0 8px; font-size:28px; letter-spacing:-0.02em; }
    .row { display:flex; gap:12px; flex-wrap:wrap; align-items:flex-end; }
    input, select, button { border:3px solid var(--ink); border-radius:6px; padding:10px 12px; font-weight:700; font-size:14px; background:var(--surface); color:var(--ink); }
    button { background:var(--cta); cursor:pointer; box-shadow:3px 3px 0 var(--ink); }
    button:active { transform:translate(2px,2px); box-shadow:1px 1px 0 var(--ink); }
    table { width:100%; border-collapse:collapse; background:var(--surface); border:3px solid var(--ink); }
    th, td { border:2px solid var(--ink); padding:10px; text-align:left; font-family: ui-monospace, monospace; }
    th { background:var(--cta); cursor:pointer; }
    .del { background:var(--exp); }
  </style>
</head>
<body>
  <div class="card">
    <h1>MONEYBOOK · PC EDIT (LAN)</h1>
    <div id="status">Loading ledger…</div>
  </div>
  <div class="card">
    <form id="addForm" class="row">
      <select id="type"><option value="expense">EXPENSE</option><option value="income">INCOME</option></select>
      <select id="accountId"></select>
      <select id="categoryId"></select>
      <input id="amount" type="number" step="0.01" placeholder="Amount (e.g. 12.50)" required />
      <input id="dateIso" type="date" required />
      <input id="note" placeholder="Note (keyboard-first)" />
      <button type="submit">+ LOG ENTRY</button>
    </form>
  </div>
  <table>
    <thead>
      <tr>
        <th data-sort="dateIso">DATE ↕</th>
        <th data-sort="type">TYPE ↕</th>
        <th data-sort="accountName">ACCOUNT ↕</th>
        <th data-sort="categoryName">CATEGORY ↕</th>
        <th data-sort="note">NOTE ↕</th>
        <th data-sort="amountCents">AMOUNT ↕</th>
        <th>ACTIONS</th>
      </tr>
    </thead>
    <tbody id="rows"></tbody>
  </table>
  <script>
    let snapshot = { accounts: [], categories: [], transactions: [] };
    let sortKey = 'dateIso', sortDir = -1;
    const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
    async function load() {
      const res = await fetch('/api/snapshot');
      snapshot = await res.json();
      document.getElementById('accountId').innerHTML = snapshot.accounts.map(a => '<option value="'+a.id+'">'+esc(a.name)+'</option>').join('');
      document.getElementById('categoryId').innerHTML = snapshot.categories.map(c => '<option value="'+c.id+'">'+esc(c.name)+'</option>').join('');
      document.getElementById('dateIso').value = new Date().toISOString().slice(0,10);
      document.getElementById('status').textContent = snapshot.transactions.length + ' transactions loaded';
      render();
    }
    function render() {
      const sorted = [...snapshot.transactions].sort((a,b) => (a[sortKey] > b[sortKey] ? 1 : -1) * sortDir);
      document.getElementById('rows').innerHTML = sorted.map(t =>
        '<tr><td>'+esc(t.dateIso.slice(0,10))+'</td><td>'+esc(t.type.toUpperCase())+'</td><td>'+esc(t.accountName)+'</td><td>'+esc(t.categoryName||'—')+'</td><td><input value="'+esc(t.note||'')+'" onchange="updateNote('+t.id+', this.value)" /></td><td>'+(t.amountCents/100).toFixed(2)+'</td><td><button class="del" onclick="delTx('+t.id+')">DEL</button></td></tr>'
      ).join('');
    }
    document.querySelectorAll('th[data-sort]').forEach(th => th.onclick = () => {
      const k = th.dataset.sort; sortDir = sortKey === k ? -sortDir : 1; sortKey = k; render();
    });
    window.updateNote = async (id, note) => {
      await fetch('/api/transactions/'+id, { method:'PUT', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ note }) });
      await load();
    };
    window.delTx = async (id) => {
      await fetch('/api/transactions/'+id, { method:'DELETE' });
      await load();
    };
    document.getElementById('addForm').onsubmit = async (e) => {
      e.preventDefault();
      const amt = Math.round(parseFloat(document.getElementById('amount').value) * 100);
      await fetch('/api/transactions', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({
          type: document.getElementById('type').value,
          accountId: Number(document.getElementById('accountId').value),
          categoryId: Number(document.getElementById('categoryId').value) || null,
          amountCents: amt,
          dateIso: document.getElementById('dateIso').value + 'T12:00:00',
          note: document.getElementById('note').value || null
        })
      });
      document.getElementById('amount').value = '';
      document.getElementById('note').value = '';
      await load();
    };
    load();
  </script>
</body>
</html>`;
}

/**
 * Pure HTTP router for the embedded PC Edit LAN server. Handles GET `/`,
 * GET `/api/snapshot`, POST `/api/transactions`, PUT `/api/transactions/:id`,
 * and DELETE `/api/transactions/:id`.
 */
export async function handlePcEditHttpRequest(
  db: SqlDatabase,
  method: string,
  path: string,
  rawBody = '',
): Promise<PcEditHttpResponse> {
  const upperMethod = method.toUpperCase();
  const cleanPath = path.split('?')[0];

  try {
    if (upperMethod === 'GET' && cleanPath === '/') {
      return {
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: renderPcEditHtml(),
      };
    }

    if (upperMethod === 'GET' && cleanPath === '/api/snapshot') {
      const accountRepo = new AccountRepository(db);
      const categoryRepo = new CategoryRepository(db);
      const ledgerRepo = new LedgerRepository(db);
      const [accounts, categories, transactions] = await Promise.all([
        accountRepo.listAccounts({ includeHidden: false }),
        categoryRepo.listCategories(),
        ledgerRepo.listTransactionsInRange('0000-01-01', '9999-12-31', { limit: 500 }),
      ]);
      return {
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ accounts, categories, transactions }),
      };
    }

    if (upperMethod === 'POST' && cleanPath === '/api/transactions') {
      const payload = JSON.parse(rawBody) as CreateTransactionInput;
      const created = await new LedgerRepository(db).createTransaction(payload);
      return {
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(created),
      };
    }

    const txMatch = /^\/api\/transactions\/(\d+)$/.exec(cleanPath);
    if (txMatch) {
      const id = Number(txMatch[1]);
      const ledger = new LedgerRepository(db);
      if (upperMethod === 'PUT') {
        const patch = JSON.parse(rawBody) as UpdateTransactionInput;
        const updated = await ledger.updateTransaction(id, patch);
        return {
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(updated),
        };
      }
      if (upperMethod === 'DELETE') {
        await ledger.deleteTransaction(id);
        return {
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ deleted: id }),
        };
      }
    }

    return {
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Not found' }),
    };
  } catch (err) {
    return {
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ error: err instanceof Error ? err.message : 'Bad request' }),
    };
  }
}

export interface PcEditServerHandle {
  running: boolean;
  url?: string;
  reason?: string;
  stop: () => void;
}

export function startPcEditLanServer(
  db: SqlDatabase,
  port = PC_EDIT_DEFAULT_PORT,
): PcEditServerHandle {
  const tcpModule = getOptionalExpoModule<{
    createServer?: (cb: (socket: {
      on: (event: string, fn: (data: unknown) => void) => void;
      write: (data: string) => void;
      end: () => void;
    }) => void) => {
      listen: (opts: { port: number; host: string }) => void;
      close: () => void;
    };
  }>('TcpSockets');

  if (!tcpModule?.createServer) {
    return {
      running: false,
      reason:
        'Embedded HTTP server requires a native TCP socket module (react-native-tcp-socket) linked in the native binary.',
      stop: () => undefined,
    };
  }

  const server = tcpModule.createServer((socket) => {
    socket.on('data', async (chunk) => {
      const raw = String(chunk);
      const [head, body = ''] = raw.split('\r\n\r\n');
      const firstLine = head.split('\r\n')[0] ?? 'GET / HTTP/1.1';
      const [method = 'GET', path = '/'] = firstLine.split(' ');
      const res = await handlePcEditHttpRequest(db, method, path, body);
      socket.write(
        `HTTP/1.1 ${res.status} OK\r\nContent-Type: ${res.contentType}\r\nConnection: close\r\n\r\n${res.body}`,
      );
      socket.end();
    });
  });
  server.listen({ port, host: '0.0.0.0' });

  return {
    running: true,
    url: `http://<device-lan-ip>:${port}`,
    stop: () => server.close(),
  };
}
