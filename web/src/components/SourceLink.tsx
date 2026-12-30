/**
 * Where the source of this tabula is. The AGPL (section 13) asks whoever lets
 * others use a modified tabula over a network to offer them its source:
 * point this to yours.
 */
export const SOURCE_URL = "https://github.com/yoda-jm/tabula";

export function SourceLink() {
  return (
    <a href={SOURCE_URL} target="_blank" rel="noreferrer">
      Source code (GNU AGPL)
    </a>
  );
}
