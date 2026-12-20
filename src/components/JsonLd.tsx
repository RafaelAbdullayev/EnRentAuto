/**
 * Структурированные данные для поисковиков (schema.org).
 * `<` экранируем, чтобы строка из базы не смогла закрыть тег script.
 */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  );
}
