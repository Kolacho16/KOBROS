# KOBROS

Aplicación inicial Android/iOS con registro por correo y respaldos privados en Supabase.

## Configuración de Supabase
1. Crea o usa un proyecto Supabase.
2. En SQL Editor ejecuta el contenido de `supabase/schema.sql`.
3. En GitHub abre Settings > Secrets and variables > Actions y crea:
   - `VITE_SUPABASE_URL`: URL del proyecto Supabase.
   - `VITE_SUPABASE_ANON_KEY`: clave publishable/anon del proyecto.
4. En Supabase > Authentication > URL Configuration, configura los redirect URLs que correspondan a la aplicación.

Nunca agregues una clave `service_role` al código ni a los secretos usados para compilar la app cliente.

## Obtener el APK
Abre Actions > Build KOBROS Android APK > Run workflow. Al terminar, descarga el artefacto `KOBROS-Android-debug`. También se ejecuta al subir cambios relevantes a main.

Este primer entregable incluye cuentas por correo y almacenamiento privado de notas/respaldo por usuario. No es todavía una copia completa de Payo: los demás módulos deben definirse a partir de las pantallas y funciones concretas que se quieran reproducir.