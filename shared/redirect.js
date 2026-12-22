// Preserve old bookmarks, including workspace file names and #library.
const destination=new URL(document.querySelector('a').href);
destination.search=location.search;
destination.hash=location.hash;
location.replace(destination);
