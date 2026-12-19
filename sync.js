// Sincronização das playlists com o Supabase.
// O aparelho continua sendo a fonte principal (funciona offline). Cada playlist vira uma linha
// na tabela "playlists"; em conflito vence a edição mais recente daquela playlist.
// Exclusões viram "lápides" (deleted = true) para chegarem aos outros aparelhos.
(function (root) {
  const META_KEY = 'bpmfast.sync';
  const OVERLAP = 60 * 1000; // repuxa 1 min antes da última sincronização (gravações concorrentes)

  // Hash curto do conteúdo que sincroniza (nome + músicas + origem). Ordem das playlists não entra.
  // A origem só entra quando existe, para não mudar o hash das playlists antigas.
  function hash(p) {
    const s = JSON.stringify(p.source ? [p.name, p.songs, p.source] : [p.name, p.songs]);
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36) + s.length.toString(36);
  }
  const emptyMeta = user => ({ user: user || null, since: null, synced: {}, seen: {}, mod: {} });

  // Anota quando cada playlist mudou neste aparelho (chamado a cada save).
  function track(meta, playlists, now) {
    const here = new Set();
    for (const p of playlists) {
      here.add(p.id);
      const h = hash(p);
      if (meta.seen[p.id] !== h) { meta.seen[p.id] = h; meta.mod[p.id] = now; }
    }
    for (const id of Object.keys(meta.seen)) if (!here.has(id)) { delete meta.seen[id]; meta.mod[id] = now; }
    return meta;
  }

  // Playlist de exemplo que vem no primeiro uso, sem nenhuma edição.
  const isUntouchedExample = p => p.name === 'Ensaio (exemplo)' && p.songs.length === 4 && p.songs.every(s => s.bpmSource === 'exemplo');

  // Junta as linhas vindas da nuvem com as playlists locais. Função pura (testável).
  // Devolve { playlists, changed, push } — push são as linhas a enviar.
  function merge(local, meta, rows, now) {
    let out = local.slice(), changed = false;
    const idx = id => out.findIndex(p => p.id === id);
    const dirty = id => {
      const i = idx(id), s = meta.synced[id];
      if (s === undefined) return false; // nunca sincronizada aqui: a nuvem vence
      return i < 0 ? true : hash(out[i]) !== s;
    };
    // Primeira sincronização em uma conta que já tem playlists: não sobe o exemplo intocado.
    if (meta.since == null && rows.some(r => !r.deleted)) {
      const before = out.length;
      out = out.filter(p => !(meta.synced[p.id] === undefined && isUntouchedExample(p)));
      if (out.length !== before) changed = true;
    }
    for (const r of rows) {
      if (dirty(r.id) && (meta.mod[r.id] || 0) > Number(r.modified || 0)) continue; // edição local é mais nova
      const i = idx(r.id);
      if (r.deleted) {
        if (i >= 0) { out.splice(i, 1); changed = true; }
        delete meta.synced[r.id]; delete meta.seen[r.id]; delete meta.mod[r.id];
        continue;
      }
      const p = { id: r.id, name: r.name || 'Sem nome', songs: Array.isArray(r.songs) ? r.songs : [] };
      // source: link da playlist do Spotify/YouTube. Se a coluna ainda não existe no banco, mantém a local.
      const source = 'source' in r ? r.source : i >= 0 ? out[i].source : null;
      if (source) p.source = source;
      const h = hash(p);
      if (i >= 0) { if (hash(out[i]) !== h) { out[i] = p; changed = true; } }
      else { out.splice(Math.max(0, Math.min(Number(r.position) || 0, out.length)), 0, p); changed = true; }
      meta.synced[r.id] = h; meta.seen[r.id] = h; meta.mod[r.id] = Number(r.modified) || now;
    }
    const push = [];
    out.forEach((p, position) => {
      const h = hash(p);
      if (meta.synced[p.id] !== h) push.push({ id: p.id, name: p.name, songs: p.songs, source: p.source || null, position, deleted: false, modified: meta.mod[p.id] || now, _h: h });
    });
    const here = new Set(out.map(p => p.id));
    for (const id of Object.keys(meta.synced)) if (!here.has(id)) push.push({ id, name: '', songs: [], source: null, position: 0, deleted: true, modified: meta.mod[id] || now, _h: null });
    return { playlists: out, changed, push };
  }

  // Controlador: login, agenda de sincronização e conversa com o Supabase.
  function createSync(o) {
    // o: { url, key, getPlaylists(), apply(playlists), canApply(), onChange(state), redirect }
    const store = o.storage || root.localStorage;
    let meta; try { meta = JSON.parse(store.getItem(META_KEY)) || emptyMeta(); } catch { meta = emptyMeta(); }
    const saveMeta = () => { try { store.setItem(META_KEY, JSON.stringify(meta)); } catch {} };
    const st = { ready: false, user: null, busy: false, last: meta.last || null, error: '', notice: '', offline: false };
    const emit = () => o.onChange && o.onChange({ ...st });
    let sb = null, timer = null, running = false, again = false, channel = null;
    let noSource = false; // banco sem a coluna "source" (schema.sql antigo): sincroniza sem ela
    const missingSource = e => /source/.test(String(e?.message || '')) && /column|schema cache/i.test(String(e?.message || ''));

    const client = () => sb || (sb = root.supabase.createClient(o.url, o.key, {
      auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: true, autoRefreshToken: true, storageKey: 'bpmfast.auth' }
    }));

    function friendly(e) {
      const m = String(e?.message || e || '');
      if (/Failed to fetch|NetworkError|Load failed|network/i.test(m)) { st.offline = true; return 'Sem internet. As mudanças ficam no aparelho e sobem quando a conexão voltar.'; }
      if (/relation .*playlists.* does not exist|Could not find the table/i.test(m)) return 'A tabela "playlists" não existe no Supabase. Rode o arquivo supabase/schema.sql no SQL Editor.';
      if (/provider is not enabled|Unsupported provider/i.test(m)) return 'Este tipo de login não está ativado no Supabase (Authentication → Sign In / Providers).';
      if (/Invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
      if (/Email not confirmed/i.test(m)) return 'Falta confirmar o e-mail: toque no link que enviamos e depois tente entrar de novo.';
      if (/already registered|already exists/i.test(m)) return 'Esse e-mail já tem conta. Use Entrar.';
      if (/Password should be|weak password/i.test(m)) return 'Senha fraca: use pelo menos 6 caracteres.';
      if (/Signups not allowed|signup.*disabled/i.test(m)) return 'Criação de contas desativada no Supabase.';
      if (/Email address .* (is )?invalid|not authorized/i.test(m)) return 'O Supabase não aceitou este e-mail. No plano gratuito sem SMTP próprio, só e-mails da equipe do projeto recebem mensagens.';
      if (/expired|invalid.*(otp|token)|Token has expired/i.test(m)) return 'O link expirou ou já foi usado. Tente entrar com e-mail e senha.';
      if (/rate limit|too many/i.test(m)) return 'Muitas tentativas. Espere um pouco e tente de novo.';
      return m || 'Falha na sincronização.';
    }

    async function pull() {
      const rows = []; const since = meta.since ? new Date(Date.parse(meta.since) - OVERLAP).toISOString() : null;
      for (let from = 0; ; from += 1000) {
        let q = client().from('playlists').select('id,name,songs,position,deleted,modified,updated_at' + (noSource ? '' : ',source')).order('updated_at').range(from, from + 999);
        if (since) q = q.gt('updated_at', since);
        const { data, error } = await q;
        if (error && !noSource && missingSource(error)) { noSource = true; from -= 1000; continue; }
        if (error) throw error;
        rows.push(...data); if (data.length < 1000) break;
      }
      return rows;
    }

    async function run() {
      if (!st.user) return;
      if (o.canApply && !o.canApply()) { schedule(3000); return; } // usuário editando: tenta daqui a pouco
      running = true; st.busy = true; st.error = ''; emit();
      try {
        if (meta.user !== st.user.id) { meta = emptyMeta(st.user.id); track(meta, o.getPlaylists(), Date.now()); }
        const rows = await pull();
        if (o.canApply && !o.canApply()) { running = false; st.busy = false; emit(); schedule(3000); return; }
        track(meta, o.getPlaylists(), Date.now());
        const m = merge(o.getPlaylists(), meta, rows, Date.now());
        const maxTs = rows.reduce((a, r) => (r.updated_at > a ? r.updated_at : a), meta.since || '');
        if (m.changed) o.apply(m.playlists);
        if (m.push.length) {
          const up = () => client().from('playlists').upsert(m.push.map(({ _h, source, ...r }) => ({ ...r, ...(noSource ? {} : { source }), user_id: st.user.id })), { onConflict: 'user_id,id' });
          let { error } = await up();
          if (error && !noSource && missingSource(error)) { noSource = true; ({ error } = await up()); }
          if (error) throw error;
          for (const r of m.push) { if (r.deleted) { delete meta.synced[r.id]; delete meta.mod[r.id]; } else meta.synced[r.id] = r._h; }
        }
        meta.since = maxTs || new Date(0).toISOString();
        meta.last = st.last = new Date().toISOString(); st.offline = false;
        saveMeta();
      } catch (e) { saveMeta(); st.error = friendly(e); }
      running = false; st.busy = false; emit();
      if (again) { again = false; schedule(500); }
    }
    function schedule(ms = 0) {
      if (!st.user) return;
      if (running) { again = true; return; }
      clearTimeout(timer); timer = setTimeout(run, ms);
    }
    // Chamado a cada save(): anota mudanças e agenda envio.
    function touched() {
      track(meta, o.getPlaylists(), Date.now()); saveMeta();
      const dirty = o.getPlaylists().some(p => meta.synced[p.id] !== meta.seen[p.id]) || Object.keys(meta.synced).some(id => !(id in meta.seen));
      if (dirty) schedule(2000);
    }

    function listen() {
      try {
        if (channel) client().removeChannel(channel);
        channel = client().channel('pl-' + st.user.id)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'playlists', filter: 'user_id=eq.' + st.user.id }, () => schedule(800))
          .subscribe();
      } catch {}
    }
    function setUser(u) {
      const was = st.user?.id; st.user = u ? { id: u.id, email: u.email || '' } : null; emit();
      if (st.user && st.user.id !== was) { listen(); schedule(0); }
    }

    async function init() {
      const c = client();
      // Volta do login com Google ou link mágico: ?sb=1&code=...
      const qs = new URLSearchParams(location.search);
      if (qs.has('sb')) {
        history.replaceState(null, '', location.pathname);
        const code = qs.get('code'), err = qs.get('error_description'), confirm = qs.get('sb') === 'confirm';
        if (err) st.error = friendly(err);
        else if (code) {
          const { error } = await c.auth.exchangeCodeForSession(code);
          // Link de confirmação aberto em outro navegador (ex.: Safari em vez do app instalado): o e-mail já foi confirmado.
          if (confirm) st.notice = error ? 'E-mail confirmado! Agora entre com seu e-mail e senha (no app instalado, se for o caso).' : 'E-mail confirmado!';
          else if (error) st.error = friendly(error);
        }
      }
      c.auth.onAuthStateChange((ev, session) => setTimeout(() => setUser(session?.user), 0));
      const { data } = await c.auth.getSession();
      st.ready = true; setUser(data.session?.user);
      root.addEventListener('online', () => { st.offline = false; schedule(0); });
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') schedule(300); });
    }

    return {
      init, touched, schedule,
      state: () => ({ ...st }),
      async signIn(email, password) {
        const { error } = await client().auth.signInWithPassword({ email, password });
        if (error) throw new Error(friendly(error));
      },
      // Devolve true se já entrou; false se o Supabase pediu confirmação por e-mail.
      async signUp(email, password) {
        const { data, error } = await client().auth.signUp({ email, password, options: { emailRedirectTo: o.redirect + '?sb=confirm' } });
        if (error) throw new Error(friendly(error));
        if (data.user && Array.isArray(data.user.identities) && !data.user.identities.length) throw new Error('Esse e-mail já tem conta. Use Entrar.');
        return !!data.session;
      },
      async google() {
        const { error } = await client().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: o.redirect + '?sb=1' } });
        if (error) throw new Error(friendly(error));
      },
      async signOut() {
        // Sai só neste aparelho. As playlists continuam aqui; ao entrar de novo, a nuvem vence nas repetidas.
        try { await client().auth.signOut({ scope: 'local' }); } catch {}
        if (channel) { try { client().removeChannel(channel); } catch {} channel = null; }
        meta = emptyMeta(); st.last = null; saveMeta(); setUser(null);
      }
    };
  }

  const api = { hash, track, merge, createSync, emptyMeta, isUntouchedExample };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BPMSync = api;
})(typeof window !== 'undefined' ? window : globalThis);
