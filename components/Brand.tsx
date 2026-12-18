import Link from "next/link";
export default function Brand() {
  return (
    <Link className="brand" href="/" aria-label="LendLoop home">
      <svg
        width="42"
        height="38"
        viewBox="0 0 44 38"
        fill="none"
        stroke="currentColor"
        strokeWidth="5"
        aria-hidden="true"
      >
        <rect
          x="4"
          y="13"
          width="25"
          height="16"
          rx="8"
          transform="rotate(-40 16 21)"
        />
        <rect
          x="15"
          y="9"
          width="25"
          height="16"
          rx="8"
          transform="rotate(-40 28 17)"
        />
      </svg>
      LendLoop
    </Link>
  );
}
