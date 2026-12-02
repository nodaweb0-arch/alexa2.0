// API de consumo eléctrico.
//   POST /api/consumo  { corriente, temperatura, humedad, rele, segundos }  -> guarda una lectura
//   GET  /api/consumo?dias=14                                               -> historial por día
//
// Variables de entorno en Vercel:
//   SUPABASE_URL          (ej: https://abcd1234.supabase.co)
//   SUPABASE_SERVICE_KEY  (la "service_role" key; NUNCA ponerla en el index.html)
//   VOLTAJE               (opcional, por defecto 220)

const num = v => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v));

async function supabase(path, opciones = {}) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) throw new Error('Faltan SUPABASE_URL o SUPABASE_SERVICE_KEY en Vercel');
  const r = await fetch(url.replace(/\/$/, '') + '/rest/v1/' + path, {
    ...opciones,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...(opciones.headers || {})
    }
  });
  const txt = await r.text();
  const data = txt ? JSON.parse(txt) : null;
  if (!r.ok) throw new Error(data?.message || 'Error de Supabase HTTP ' + r.status);
  return data;
}

// Fecha de hoy en Argentina, formato AAAA-MM-DD
function hoyAR(offsetDias = 0) {
  const d = new Date(Date.now() + offsetDias * 86400000);
  return d.toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
}

export default async function handler(req, res) {
  try {
    if (req.method === 'POST') {
      const b = req.body || {};
      const corriente = num(b.corriente);
      if (corriente === null || corriente < 0 || corriente > 100)
        return res.status(400).json({ error: 'corriente inválida' });

      // Intervalo entre 1 s y 10 min, para que un dato raro no infle el consumo.
      const segundos = Math.round(Math.min(600, Math.max(1, num(b.segundos) ?? 60)));
      const voltaje = num(process.env.VOLTAJE) ?? 220;
      const energia_wh = corriente * voltaje * (segundos / 3600);

      await supabase('lecturas', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          corriente,
          temperatura: num(b.temperatura),
          humedad: num(b.humedad),
          rele: typeof b.rele === 'boolean' ? b.rele : null,
          segundos,
          energia_wh
        })
      });
      return res.status(200).json({ ok: true, energia_wh });
    }

    if (req.method === 'GET') {
      const dias = Math.min(365, Math.max(1, Math.round(num(req.query?.dias) ?? 14)));
      const desde = hoyAR(-(dias - 1));
      const filas = await supabase(
        `consumo_diario?select=*&dia=gte.${desde}&order=dia.desc`
      );
      return res.status(200).json({ hoy: hoyAR(), voltaje: num(process.env.VOLTAJE) ?? 220, dias: filas });
    }

    return res.status(405).json({ error: 'Método no permitido' });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
