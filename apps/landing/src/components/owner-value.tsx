import { isOwnerFactMissing, type OwnerFact } from '@/content/legal';

/**
 * Renders a confirmed owner fact, or a clearly marked placeholder while the
 * owner has not supplied it. Never invents organisation, contact, or legal
 * details.
 */
export function OwnerValue({ fact, short = false }: { fact: OwnerFact; short?: boolean }) {
  if (isOwnerFactMissing(fact)) {
    return (
      <span className="owner-placeholder" data-owner-fact="missing">
        {short ? fact.shortPlaceholder : fact.placeholder}
      </span>
    );
  }

  return <>{fact.value}</>;
}
