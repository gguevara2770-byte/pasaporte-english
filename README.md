# Pasaporte English · app

Curso de inglés para hispanohablantes, gratis e instalable en el celular (PWA):
Básico (12 módulos), Intermedio (12) y Avanzado (6), de A1 a C1, con video introductorio,
lecciones, escritura con corrección, práctica, escucha, lectura, examen final, tutor IA, escenas de películas, viajes y karaoke.

## Carpetas

| Carpeta / archivo | Qué es |
|---|---|
| `publicar/` | La app (página, datos, íconos). Cloudflare Pages la publica desde aquí. |
| `functions/api/cuenta.js` | Cuentas: registro, inicio de sesión, progreso en la nube, recuperar contraseña y panel de administrador. |
| `functions/api/tutor.js` | Tutor IA y corrección de oraciones con Gemini. |
| `functions/_lib.js` | Base de datos D1 y criptografía compartidas. |

## Publicar en Cloudflare Pages (una sola vez)

1. **Base de datos:** en https://dash.cloudflare.com → **Storage & Databases → D1** → **Create database** → nombre `pasaporte` → Create.
2. **Sitio:** **Workers & Pages → Create → Pages → Connect to Git** → elige el repositorio `pasaporte-english`.
   - Framework preset: **None** · Build command: *(vacío)* · Build output directory: **publicar** → **Save and Deploy**.
3. **Enlazar la base de datos:** en el proyecto → **Settings → Bindings → Add → D1 database** → Variable name **DB** → base `pasaporte` → Save.
4. **Variables y claves:** **Settings → Variables and Secrets → Add** (tipo *Secret*):
   - `GEMINI_API_KEY` = tu clave gratuita de https://aistudio.google.com/apikey (tutor IA).
   - `ADMIN_KEY` = una clave larga que solo tú conozcas (panel `/#admin`, mínimo 12 caracteres).
   - Opcional: `BREVO_API_KEY` + `MAIL_FROM` (correos para recuperar contraseña), `SOPORTE_WHATSAPP`, `MENSAJES_DIA`.
5. **Deployments → Retry deployment** (o haz un nuevo commit) para que tome las variables.

## Actualizar la app

Cada `git push` a `main` publica una versión nueva. Sube el número de `CACHE` en `publicar/sw.js` para que los celulares descarguen la versión nueva.
