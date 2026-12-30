# Reto 15 flexiones

Web para un reto diario en grupo: un vídeo por persona y día, de 3:00 a 3:00 (hora de Madrid).

1. Crea un proyecto en Supabase y publica la función `supabase/functions/entrar` sin verificación de JWT (comprueba ella misma el código del grupo).
2. En **SQL Editor**, pega `supabase.sql` con tu propio código de grupo y ejecútalo. No subas ese código aquí.
3. Copia en `config.js` la **Project URL** y la clave **publishable** (o **anon**).
4. GitHub Pages publica la rama `gh-pages`. Para actualizar la web: `git push origin main main:gh-pages`.

Los archivos de vídeo se borran a los 30 días; los días cumplidos se conservan.

Avisos: publica también `supabase/functions/avisos` sin verificación de JWT (comprueba su propia clave interna) y ejecuta `supabase/avisos.sql`. Avisan a 5 h, 3 h, 1 h y 10 min del cierre a quien le falte el vídeo, y a los demás cuando alguien sube el suyo.
