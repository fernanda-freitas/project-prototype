import styles from "./PathGallery.module.css";

/** Temporary: lets the team jump between shapes. Remove once autoplay is final. */
export function ShapeToggle({
  count,
  index,
  onSelect,
}: {
  count: number;
  index: number;
  onSelect: (index: number) => void;
}) {
  return (
    <nav className={styles.toggle} aria-label="Choose a shape">
      {Array.from({ length: count }, (_, i) => (
        <button
          key={i}
          type="button"
          aria-label={`Shape ${i + 1}`}
          aria-pressed={i === index}
          onClick={() => onSelect(i)}
        >
          {i + 1}
        </button>
      ))}
    </nav>
  );
}
