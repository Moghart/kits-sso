/* Modo sin IA de Kits SSO: arma listado, MIPER y procedimiento con la biblioteca de tareas y peligros ya evaluados
   (kits guardados + biblioteca validada con la prevencionista). Todo corre en el navegador y no gasta créditos.
   window.kxSinIA.preparar(D, bib, extras) y luego sugerirTarea / sugerirFilas / armarProc / dividirDescripcion / kitsParecidos. */
(function(){
'use strict';
const norm = s => String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9 ]/g,' ');
const STOP = new Set(('de la el los las y en con del al a por para o u un una se su sus que como sin sobre entre desde hasta e lo le les ' +
  'cada segun tipo zona area equipo equipos trabajo trabajos tarea tareas actividad actividades realizar ejecutar efectuar mediante ' +
  'nuevo nueva nuevos nuevas mismo misma esta este estos estas ese esa otro otra otros otras todo toda todos todas parte partes ' +
  'cv chp correa sector lugar segun caso utilizando usando hacia via etc').split(' '));
const tok = s => norm(s).split(/\s+/).filter(w => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w)).map(w => w.slice(0, 6));
const esElectrico = t => /el[eé]ctric|instrument/i.test((t.cargos||[]).join(' ') + ' ' + (t.cargo||''));

const PAR = { k: 4, voto: 0.3, rf: 0.35, krf: 5, baja: 0.3, ctx: 0.25 };  // calibrado contra 60 kits hechos con IA (dic-2026)
/* Equipos que delatan que un texto viene de otra actividad: si el kit no los nombra, se prefiere otra fila o se marca para revisar. */
const EQUIPOS = ['apron','feeder','oruga','picarocas','picador','manlift','polin','raspador','chute','recamara','araña','arana','buje','festoon','semaforo','aire acondicionado','vdf','variador','winche','stockpile','poste','taza','porton','lanza','capota','guardera','gualdera','clamp','chancador','polea','reductor','harnero','tolva','cilindro','rotor','carbones','portacarbon','anillo','transformador','ups','bateria','camara de','sensor','mps','pluma','camion','andamio','tecle','soldadura','oxicorte','esmeril'];
function ajenos(ctxTexto){ const c = norm(ctxTexto); return EQUIPOS.filter(e => !c.includes(norm(e))); }
function mencionaAjeno(f, aj, d){ const t = norm(f[1] + ' ' + med(d, f[6])); return aj.find(e => new RegExp('\\b' + norm(e)).test(t)) || null; }
let D = null, B = null, DOCS = [], IDF = {}, N = 0, CODES = new Set();

function vector(tokens){
  const tf = {}; for (const w of tokens) tf[w] = (tf[w] || 0) + 1;
  let n2 = 0; const v = {};
  for (const w in tf){ const x = (1 + Math.log(tf[w])) * (IDF[w] || Math.log(1 + N)); v[w] = x; n2 += x * x; }
  return { v, n: Math.sqrt(n2) || 1 };
}
function sim(a, b){ let s = 0; const [p, q] = Object.keys(a.v).length < Object.keys(b.v).length ? [a, b] : [b, a]; for (const w in p.v) if (q.v[w]) s += p.v[w] * q.v[w]; return s / (a.n * b.n); }

/* extras: tareas de kits nuevos ({t, k, rf, en, lf, ev, cp, yf, ca, f:[[codigo, peligro, P, C, Pr, Cr, medidas(texto), jer, vi, vr]]}) */
function preparar(data, bib, extras){
  D = data; B = bib; CODES = new Set((D.catalogo||[]).map(c => c.cod));
  const todas = [...(extras||[]), ...(bib.tareas||[])];
  const vistos = new Set(); DOCS = [];
  for (const t of todas){ const c = norm(t.t).trim(); if (!c || vistos.has(c + '|' + t.k)) continue; vistos.add(c + '|' + t.k); DOCS.push({ ...t, tk: tok(t.t) }); }
  N = DOCS.length; const df = {};
  for (const d of DOCS) for (const w of new Set(d.tk)) df[w] = (df[w] || 0) + 1;
  IDF = {}; for (const w in df) IDF[w] = Math.log(1 + N / df[w]);
  for (const d of DOCS){ d.vec = vector(d.tk); d.vkt = d.kt ? vector(tok(d.kt)) : null; }
  return DOCS.length;
}
const med = (d, i) => typeof i === 'number' ? (B.med[i] || '') : String(i || '');
function buscar(texto, opt){
  opt = opt || {}; const q = vector(tok(texto)); const r = [];
  const qc = opt.ctx ? vector(tok(opt.ctx)) : null;   // título y equipo del kit: prefiere tareas de actividades parecidas (evita traer otro equipo)
  for (const d of DOCS){
    if (opt.solo && d.o !== opt.solo) continue;
    if (opt.excluir && opt.excluir(d)) continue;
    const s0 = sim(q, d.vec); if (s0 <= 0.05) continue;
    r.push([qc && d.vkt ? s0 + PAR.ctx * sim(qc, d.vkt) : s0, d, s0]);
  }
  return r.sort((a, b) => b[0] - a[0]).slice(0, opt.n || 8);
}
function rfDisparadores(texto){
  const out = new Set(), en = [];
  for (const d of (B.disp||[])){ let re; try { re = new RegExp(d.p, 'i'); } catch(e){ continue; } if (!re.test(texto)) continue; en.push(d.e); for (const c of d.c){ const m = /_RF(\d\d)/.exec(c); if (m) out.add('RF' + m[1]); } }
  return { rf: [...out], en: [...new Set(en)] };
}
const rfValido = r => !!(D.rfcat && D.rfcat[r]);

/* Listado: energía, línea de fuego, RF, control principal y "¿y si falla?" de la tarea más parecida ya analizada. */
function sugerirTarea(t, opt){
  const texto = t.tarea || '';
  const m = buscar(texto, { solo: 'kit', n: 5, excluir: opt && opt.excluir, ctx: opt && opt.ctx });
  const best = m[0], conf = best ? best[2] : 0;
  const peso = {}; let tot = 0;
  for (const [s, d] of m.slice(0, PAR.krf)){ const w = s * s; tot += w; for (const r of d.rf || []) peso[r] = (peso[r] || 0) + w; }
  let rf = Object.keys(peso).filter(r => peso[r] >= PAR.rf * tot);
  const dp = rfDisparadores(texto);
  if (conf < 0.3) rf = [...new Set([...rf, ...dp.rf])];
  if (!esElectrico(t) && rf.includes('RF01')){ rf = rf.filter(r => r !== 'RF01'); if (!rf.includes('RF04')) rf.push('RF04'); }
  rf = rf.filter(rfValido).sort();
  const d = best && conf >= 0.25 ? best[1] : null;
  return { ...t, energias: d && d.en.length ? d.en.slice() : dp.en, linea_fuego: d ? d.lf : '', evento: d ? d.ev : '', rf,
    control_principal: d ? d.cp : '', y_si_falla: d ? d.yf : '', cargos: (t.cargos && t.cargos.length) ? t.cargos : (d && d.ca && d.ca.length ? d.ca.slice() : ['Mecánico']), conf: Math.round(conf * 100) / 100, fuente: d ? d.k : '' };
}

/* MIPER: filas de las tareas más parecidas (votación por código) y una fila por cada RF del listado que falte. */
function filaCatalogo(cod, tarea_n){
  const c = (D.catalogo||[]).find(x => x.cod === cod); if (!c) return null;
  const p = c.pares[0] || [], num = typeof p[0] === 'number';
  const m = /_RF(\d\d)/.exec(cod), rf = m && D.rfcat['RF' + m[1]];
  const medidas = rf ? (rf.nombre + '\nControles críticos:\n' + (rf.preventivos||[]).map(x => '- ' + x.cod + ' ' + x.nombre).join('\n') + '\nMitigadores:\n' + (rf.mitigadores||[]).map(x => '- ' + x.cod + ' ' + x.nombre).join('\n')) : '';
  return { tarea_n, codigo: cod, peligro: (c.ej||[])[0] || cod.replace(/^\([^)]*\)_/, '').replace(/_/g, ' '), P: num ? p[0] : null, C: num ? p[1] : null, Pr: num ? p[2] : null, Cr: num ? p[3] : null,
    val_inh: num ? null : p[0] + '|', val_res: num ? null : p[1] + '|', medidas, jerarquia: 'CONTROLES ADMINISTRATIVOS', origen: 'catalogo' };
}
function aFila(f, d, tarea_n){
  return { tarea_n, codigo: f[0], peligro: f[1], P: f[2] || null, C: f[3] || null, Pr: f[4] || null, Cr: f[5] || null, medidas: med(d, f[6]), jerarquia: f[7],
    val_inh: f[2] ? null : (f[8] || null), val_res: f[4] ? null : (f[9] || null), origen: d.k };
}
function sugerirFilas(t, opt){
  opt = opt || {}; const texto = t.tarea || '';
  const m = buscar(texto, { n: Math.max(6, PAR.k + 2), excluir: opt.excluir, ctx: opt.ctx });
  const conf = m.length ? Math.max(...m.map(x => x[2])) : 0;
  const kitM = m.filter(([, d]) => d.o === 'kit').slice(0, PAR.k);
  const voto = {}; let tot = 0;
  for (const [s, d] of kitM){ tot += s; for (const c of new Set(d.f.map(f => f[0]))) voto[c] = (voto[c] || 0) + s; }
  const elegidos = Object.keys(voto).filter(c => voto[c] >= PAR.voto * tot && CODES.has(c));
  const filas = [], aj = opt.ctxTexto ? ajenos(opt.ctxTexto + ' ' + texto) : [];
  let amplio = null;
  const elegir = (c) => {   // la fila de ese código de la tarea más parecida que no nombre otro equipo; si no hay, la mejor y queda marcada
    let primera = null;
    const ver = lista => { for (const [, d] of lista){ const f = d.f.find(x => x[0] === c); if (!f) continue; const a = mencionaAjeno(f, aj, d); if (!a) return aFila(f, d, t.n); if (!primera) primera = { ...aFila(f, d, t.n), revisar: a }; } return null; };
    let r = ver(m); if (r) return r;
    if (aj.length){ amplio = amplio || buscar(texto, { n: 30, excluir: opt.excluir, ctx: opt.ctx }); r = ver(amplio.slice(0, 15)); if (r) return r; }
    return primera;
  };
  for (const c of elegidos){ const f = elegir(c); if (f) filas.push(f); }
  if (!filas.length && m.length){ const [, d] = m[0]; for (const f of d.f) if (CODES.has(f[0])) filas.push(aFila(f, d, t.n)); }
  // Cada RF del listado con al menos un peligro de ese RF (como pide la trazabilidad).
  for (const r of (t.rf||[])){
    const tag = '_RF' + r.slice(2);
    if (filas.some(f => f.codigo.includes(tag + '_') || f.codigo.endsWith(tag))) continue;
    if (![...CODES].some(c => c.includes(tag))) continue;
    const cand = buscar(texto + ' ' + (D.rfcat[r] ? D.rfcat[r].nombre : ''), { n: 40, excluir: opt.excluir, ctx: opt.ctx }).filter(([, d]) => d.f.some(f => f[0].includes(tag) && CODES.has(f[0])));
    if (cand.length){ let pick = null; for (const [, d] of cand.slice(0, 12)){ const f = d.f.find(x => x[0].includes(tag) && CODES.has(x[0])); if (!mencionaAjeno(f, aj, d)){ pick = aFila(f, d, t.n); break; } }
      if (!pick){ const [, d] = cand[0]; const f = d.f.find(x => x[0].includes(tag) && CODES.has(x[0])); pick = { ...aFila(f, d, t.n), revisar: mencionaAjeno(f, aj, d) }; } filas.push(pick); }
    else { const cod = [...CODES].find(c => c.includes(tag)); const f = filaCatalogo(cod, t.n); if (f) filas.push(f); }
  }
  let out = filas;
  if (!esElectrico(t)) out = out.filter(f => !/_RF01_/.test(f.codigo));
  const vistos = new Set(); out = out.filter(f => { const k = f.codigo + '|' + f.peligro; if (vistos.has(k)) return false; vistos.add(k); return true; });
  return { filas: out.slice(0, 10), conf: Math.round(conf * 100) / 100, fuente: m.length ? m[0][1].k : '' };
}

/* Listado desde la descripción: una tarea por frase, con coordinación al inicio y entrega al final si hay bloqueo. */
function dividirDescripcion(desc){
  const partes = String(desc||'').replace(/\r/g, '').split(/\n+|(?<=[.;])\s+|\s+(?:luego|después|posteriormente|finalmente)\s*,?\s+/i)
    .map(s => s.replace(/^[\s\-•*\d.)]+/, '').replace(/[.;\s]+$/, '').trim()).filter(s => s.length > 8 && !/^ejemplo/i.test(s));
  const tareas = partes.map(s => s.charAt(0).toUpperCase() + s.slice(1));
  const txt = norm(desc);
  if (!tareas.some(x => /coordin|paso cero/i.test(x))) tareas.unshift('Coordinar la actividad con Operaciones, realizar Paso Cero y charla de inicio');
  if (/bloque/.test(txt) && !tareas.some(x => /desbloque/i.test(x))) tareas.push('Desbloquear, probar y entregar el equipo a Operaciones');
  if (!tareas.some(x => /orden y aseo|retiro de materiales|retirar herramientas/i.test(x))) tareas.push('Ordenar el área, retirar herramientas y residuos, y cerrar permisos');
  return tareas;
}
function kitsParecidos(texto, kits, n){
  const q = vector(tok(texto));
  return (kits||[]).filter(k => k.listado && (k.listado.tareas||[]).length).map(k => [sim(q, vector(tok((k.titulo||'') + ' ' + (k.titulo||'') + ' ' + (k.equipo||'') + ' ' + String(k.desc||'').slice(0, 400)))), k])
    .filter(([s]) => s > 0.08).sort((a, b) => b[0] - a[0]).slice(0, n || 3);
}

/* Procedimiento: riesgos y medidas por RF desde la MIPER, controles críticos del RF y textos de base. */
const ECF_RF = { RF01:[1], RF04:[1], RF02:[2], RF25:[3], RF10:[4,21], RF27:[4,21], RF13:[22,5], RF12:[6], RF03:[7], RF09:[8,1], RF07:[9], RF08:[10], RF24:[11], RF06:[12], RF31:[12], RF14:[13], RF17:[15], RF19:[16], RF11:[17], RF15:[18], RF16:[20], RF22:[22] };
function lineasMedidas(t){ return String(t||'').split(/\n+/).map(s => s.replace(/^[\s\-•*]+/, '').trim()).filter(s => s.length > 12 && !/^(medidas en orden|controles cr[ií]ticos|mitigadores|ccp\d|ccm\d)/i.test(s) && !/:$/.test(s)); }
function armarProc(k){
  const rfs = [...new Set((k.listado.tareas||[]).flatMap(t => t.rf||[]))].sort();
  const rf = {};
  for (const c of rfs){
    const tag = '_RF' + c.slice(2);
    const fs = (k.miper||[]).filter(f => !f.entorno && (f.codigo.includes(tag + '_') || f.codigo.endsWith(tag)));
    const riesgos = [...new Set(fs.map(f => String(f.peligro||'').trim()).filter(Boolean))].slice(0, 5);
    const cuenta = {}; for (const f of fs) for (const l of lineasMedidas(f.medidas)) cuenta[l] = (cuenta[l] || 0) + 1;
    const medidas = Object.entries(cuenta).sort((a, b) => b[1] - a[1]).map(x => x[0]).slice(0, 4);
    const nom = D.rfcat[c] ? D.rfcat[c].nombre : c;
    rf[c] = { riesgos: riesgos.length ? riesgos : [nom + ' durante la actividad'], medidas: medidas.length ? medidas : ['Cumplir con los controles críticos de ' + c + ' ' + nom + ' de la SIGO-G-012 antes de iniciar la tarea.'] };
  }
  const ecfN = [...new Set(rfs.flatMap(c => ECF_RF[c] || []))].sort((a, b) => a - b);
  const ecf = ecfN.map(i => 'ECF ' + i + ' ' + ((D.rfmeta.ecf||[])[i-1] || '')).filter(x => !/ $/.test(x));
  const preg = []; for (const c of rfs) for (const p of ((D.rfcat[c]||{}).preventivos||[]).slice(0, 2)) if (p.pregunta_trabajador) preg.push(p.pregunta_trabajador.split('?')[0] + '?');
  const evaluacion = [...new Set(['¿Cuáles son los pasos de la actividad ' + (k.titulo||'') + ' y en qué orden se ejecutan?', ...preg])].slice(0, 7);
  const bloquea = rfs.some(c => c === 'RF01' || c === 'RF04') || /bloque/i.test((k.listado.tareas||[]).map(t => t.tarea).join(' '));
  const txt = norm((k.listado.tareas||[]).map(t => t.tarea).join(' ') + ' ' + (k.desc||''));
  const aspectos = [['Generación de residuos industriales no peligrosos (embalajes, trapos, repuestos cambiados)', 'Contaminación del suelo', 'Segregar y disponer en los contenedores del área según el plan de manejo de residuos.']];
  if (/aceite|grasa|lubric|hidraul|solvente/.test(txt)) aspectos.push(['Derrame de aceite, grasa o fluido hidráulico', 'Contaminación del suelo', 'Usar bandejas y paños absorbentes; disponer los residuos peligrosos en el patio de salvataje.']);
  if (/soldad|oxicorte|esmeril|corte/.test(txt)) aspectos.push(['Emisión de humos y material particulado por corte o soldadura', 'Contaminación del aire', 'Usar biombos y extracción localizada; mantener extintor en el punto de trabajo.']);
  const rec = { insumos: [], herramientas: [], equipos_apoyo: [], repuestos: [], epp: [], epp_especificos: [] };
  if (/izaje|grua|puente grua|tecle|eslinga|estrobo/.test(txt)) rec.equipos_apoyo.push('Equipo de izaje certificado (completar en terreno)');
  if (/soldad|oxicorte/.test(txt)) rec.epp_especificos.push('EPP de soldador (máscara, coleto, guantes y polainas de cuero)');
  if (/altura|andamio|arnes/.test(txt)) rec.epp_especificos.push('Arnés de seguridad con doble cola y absorbedor de impacto');
  if (rfs.includes('RF01')) rec.epp_especificos.push('EPP dieléctrico y para arco eléctrico según la tensión');
  return {
    objetivo: 'Establecer la secuencia de pasos y los controles para ejecutar en forma segura la actividad ' + (k.titulo||'') + (k.equipo ? ' en ' + k.equipo : '') + ', controlando los riesgos de fatalidad ' + rfs.join(', ') + ' identificados en la MIPER.',
    rf, bloqueo: bloquea ? [{ area: k.area || '', filas: [[k.equipo || 'Equipo a intervenir', '', 'Sala eléctrica']] }] : [],
    recursos: rec, ecf, evaluacion, aspectos };
}

window.kxSinIA = { PAR, EQUIPOS, ajenos, preparar, buscar, sugerirTarea, sugerirFilas, dividirDescripcion, kitsParecidos, armarProc, tok, rfDisparadores };
})();
