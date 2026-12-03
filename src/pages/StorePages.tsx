import { useEffect, useState } from "react";
import { Link, Outlet, useLocation, useNavigate, useParams, useOutletContext } from "react-router";
import ProductCard from "../components/ProductCard";
import BrandLogo from "../components/BrandLogo";
import AnnouncementBar from "../components/AnnouncementBar";
import { normalizeProductSizes, type Product } from "../data";
import { useProducts } from "../hooks/useProducts";
import { createMeasurementAppointment, createOrder, getProduct, storeContentApi } from "../lib/api";
import { addCartItem, clearCart, getCart, getCartCount, removeCartItem, updateCartItem, type CartItem } from "../lib/cart";
import { SHABA_BRAND } from "../lib/brand";
import { trackStoreEvent } from "../lib/analytics";
import { defaultStoryContent } from "../lib/site-content";
import { applySeo, buildOrganizationSchema, getSeoConfigFromPath } from "../lib/seo";
import { LanguageSwitcher, useLanguage } from "../lib/i18n";

type TranslationContext = { language: "en" | "fr"; t: (text: string) => string };
const useTranslation = () => useOutletContext<TranslationContext>();

const Arrow = ({ diagonal = false }: { diagonal?: boolean }) => (
  <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
    {diagonal ? <path d="M7 17 17 7M8 7h9v9" /> : <path d="M5 12h14m-5-5 5 5-5 5" />}
  </svg>
);

const GridViewIcon = ({ columns }: { columns: 1 | 2 | 3 | 4 }) => (
  <span aria-hidden="true" className={`grid-view-icon grid-view-icon-${columns}`}>
    {Array.from({ length: columns * 2 }, (_, index) => <i key={index} />)}
  </span>
);

const NavIcon = ({ name }: { name: "bag" | "menu" | "close" }) => {
  const paths = {
    bag: (
      <>
        <path d="M5 8h14l-1 12H6L5 8Z" />
        <path d="M9 9V6a3 3 0 0 1 6 0v3" />
      </>
    ),
    menu: <path d="M4 8h16M4 16h16" />,
    close: <path d="m6 6 12 12M18 6 6 18" />,
  };
  return (
    <svg aria-hidden="true" className="size-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
      {paths[name]}
    </svg>
  );
};

const Wordmark = () => (
  <Link aria-label="SHABA home" className="brand-mark text-sand" to="/">
    <BrandLogo />
  </Link>
);

export function SiteLayout() {
  const { t, language } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  const isHomePage = location.pathname === "/";
  const isProductPage = location.pathname.startsWith("/products/");
  const [cartCount, setCartCount] = useState(getCartCount);
  const [addedItem, setAddedItem] = useState<CartItem | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  useEffect(() => {
    if (location.pathname.startsWith("/admin")) return;
    const seo = getSeoConfigFromPath(location.pathname);
    applySeo(seo, language);
  }, [location.pathname, language]);

  useEffect(() => {
    if (location.pathname.startsWith("/admin")) return;
    void trackStoreEvent("page_view", { path: location.pathname });
  }, [location.pathname]);

  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      if (location.pathname.startsWith("/admin") || !(event.target instanceof Element)) return;
      const control = event.target.closest("a, button");
      if (!control || control.closest("[data-no-analytics]")) return;

      const rawHref = control instanceof HTMLAnchorElement ? control.getAttribute("href") : null;
      let href = "";
      if (rawHref) {
        try {
          const targetUrl = new URL(rawHref, window.location.origin);
          if (targetUrl.origin === window.location.origin) href = targetUrl.pathname.slice(0, 160);
        } catch {
          href = "";
        }
      }
      const label = control.getAttribute("aria-label") || control.textContent?.trim().replace(/\s+/g, " ") || "control";
      void trackStoreEvent("click", { target: href || label.slice(0, 120) });
    };
    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, [location.pathname]);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 48);
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [location.pathname]);

  useEffect(() => {
    const updateCount = (event: Event) => {
      setCartCount(getCartCount());
      const item = (event as CustomEvent<{ addedItem?: CartItem }>).detail?.addedItem;
      if (item) setAddedItem(item);
    };
    window.addEventListener("shaba-cart-change", updateCount);
    return () => window.removeEventListener("shaba-cart-change", updateCount);
  }, []);

  useEffect(() => {
    if (!addedItem) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAddedItem(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [addedItem]);

  return (
    <div className="min-h-screen bg-sand text-forest">
      <div className={isHomePage ? "fixed inset-x-0 top-0 z-40" : "sticky top-0 z-40"}>
        <AnnouncementBar />
        <header className={`relative transition-all duration-500 ${
          isHomePage
            ? scrolled
              ? "border-b border-sand/10 bg-forest/95 text-sand shadow-lg backdrop-blur-md"
              : "border-b border-transparent bg-transparent text-sand"
            : "border-b border-sand/10 bg-forest text-sand"
        }`}>
          <div className="relative mx-auto flex h-20 max-w-[1440px] items-center justify-between px-5 sm:px-8 lg:h-24 lg:px-14">
            <nav className="hidden items-center gap-8 text-[10px] font-semibold uppercase tracking-[0.16em] lg:flex">
              <Link className="nav-link" to="/shop">{t("Shop")}</Link>
              <Link className="nav-link" to="/book-measurement">{t("Custom clothing")}</Link>
              <Link className="nav-link" to="/story">{t("Our story")}</Link>
            </nav>
            <button aria-label={menuOpen ? "Close menu" : "Open menu"} className="icon-button lg:hidden" onClick={() => setMenuOpen(!menuOpen)}>
              <NavIcon name={menuOpen ? "close" : "menu"} />
            </button>
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
              <Wordmark />
            </div>
            <div className="ml-auto flex items-center gap-5 text-[10px] font-semibold uppercase tracking-[0.16em]">
              <Link aria-label={`Bag with ${cartCount} items`} className="flex items-center gap-2 transition-colors hover:text-gold" to="/cart">
                <NavIcon name="bag" />
                <span className="hidden sm:inline">{t("Bag")}</span>
                <span>({cartCount})</span>
              </Link>
            </div>
          </div>
          {menuOpen && (
            <nav className="absolute inset-x-0 top-20 flex flex-col gap-6 border-t border-sand/15 bg-forest px-6 py-8 font-serif text-3xl shadow-xl lg:hidden">
                 {[["Shop", "/shop"], ["Clothing", "/book-measurement"], ["Our story", "/story"], ["Contact", "/contact"]].map(([label, to]) => (
                <Link key={label} onClick={() => setMenuOpen(false)} to={to}>{t(label)}</Link>
              ))}
            </nav>
          )}
        </header>
      </div>
      <div className="fixed bottom-5 right-4 z-[60] rounded-2xl border border-[#d4b05c]/70 bg-[#f7f2e8] p-2.5 shadow-[0_12px_35px_rgba(16,38,31,0.24)] sm:bottom-7 sm:right-7">
        <LanguageSwitcher variant="floating" />
      </div>
      {!isHomePage && !isProductPage && (
        <div className="mx-auto max-w-[1440px] px-5 pt-5 sm:px-8 lg:px-14">
          <button
            className="inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-forest/55 transition-colors hover:text-brass"
            onClick={() => {
              if (window.history.state?.idx > 0) navigate(-1);
              else navigate("/shop");
            }}
            type="button"
          >
            <svg aria-hidden="true" className="size-4 rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
              <path d="M5 12h14m-5-5 5 5-5 5" />
            </svg>
            {t("Back")}
          </button>
        </div>
      )}
      <Outlet context={{ language, t }} />
      <script
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "WebSite",
                name: SHABA_BRAND.name,
                url: SHABA_BRAND.website,
                description:
                  "SHABA creates contemporary leather goods and everyday essentials in Burundi with thoughtful design, honest materials, and lasting craftsmanship.",
                potentialAction: {
                  "@type": "SearchAction",
                  target: `${SHABA_BRAND.website}/shop?q={search_term_string}`,
                  "query-input": "required name=search_term_string",
                },
              },
              buildOrganizationSchema(),
            ],
          }),
        }}
        type="application/ld+json"
      />
      <footer className="site-footer bg-forest px-5 py-14 text-sand sm:px-8 lg:px-14">
        <div className="mx-auto grid max-w-[1440px] gap-12 border-b border-sand/15 pb-12 md:grid-cols-4">
          <div>
            <Wordmark />
            <p className="mt-5 max-w-xs text-xs leading-6 text-sand/60">{t("Rooted in Burundi. Made for what's next.")}</p>
          </div>
          <FooterColumn title={t("Explore")} links={[[t("Shop all"), "/shop"], [t("Clothing"), "/book-measurement"], [t("Sandals"), "/shop"], [t("Bags"), "/shop"]]} />
          <FooterColumn title={t("About")} links={[[t("Our story"), "/story"], [t("Contact"), "/contact"], [t("Returns & exchanges"), "/refund-policy"]]} />
        </div>
        <div className="mx-auto mt-6 flex max-w-[1440px] justify-between text-[9px] uppercase tracking-[0.18em] text-sand/45">
          <span>(c) 2025 SHABA</span>
          <div className="flex items-center gap-5">
            <Link to="/refund-policy">{t("Returns & exchanges")}</Link>
          </div>
        </div>
      </footer>
      {addedItem && (
        <div className="cart-added-overlay" onClick={() => setAddedItem(null)}>
          <section
            aria-labelledby="cart-added-title"
            aria-modal="true"
            className="cart-added-panel"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="flex items-center justify-between border-b border-forest/12 pb-4">
              <p className="text-[10px] font-semibold uppercase tracking-[0.17em] text-olive">{t("Added to your bag")}</p>
              <button aria-label="Close bag confirmation" className="grid size-9 place-items-center text-2xl leading-none text-forest/60 transition-colors hover:text-forest" onClick={() => setAddedItem(null)} type="button">x</button>
            </div>
            <div className="flex gap-4 py-5">
              <img alt="" className="size-24 shrink-0 object-cover" src={addedItem.product.image} />
              <div className="min-w-0 pt-1">
                <h2 className="text-lg font-medium leading-tight tracking-[-0.035em]" id="cart-added-title">{addedItem.product.name}</h2>
                <p className="mt-2 text-[10px] uppercase tracking-[0.14em] text-forest/55">{addedItem.product.category} - Size {addedItem.size}</p>
                <p className="mt-3 text-sm font-semibold">{addedItem.product.price}</p>
              </div>
            </div>
            <p className="border-t border-forest/12 pt-4 text-xs text-forest/60">{t("Your bag has")} {cartCount} {cartCount === 1 ? t("piece") : t("pieces")}.</p>
            <Link className="mt-5 flex min-h-12 items-center justify-between bg-forest px-5 text-[10px] font-semibold uppercase tracking-[0.15em] text-sand transition-colors hover:bg-gold hover:text-forest" onClick={() => setAddedItem(null)} to="/cart">
              {t("View bag")} <Arrow />
            </Link>
            <button className="mt-4 w-full py-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-forest/65 transition-colors hover:text-forest" onClick={() => setAddedItem(null)} type="button">{t("Continue shopping")}</button>
          </section>
        </div>
      )}
    </div>
  );
}

function FooterColumn({ title, links }: { title: string; links: [string, string][] }) {
  const { t } = useLanguage();
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">{title}</p>
      <div className="mt-5 flex flex-col gap-3 text-xs text-sand/65">
        {links.map(([label, to]) => <Link className="transition-colors hover:text-sand" key={label} to={to}>{t(label)}</Link>)}
      </div>
    </div>
  );
}

function PageIntro({ eyebrow, title, copy }: { eyebrow: string; title: string; copy: string }) {
  const { t } = useTranslation();
  return (
    <section className="shop-page-intro px-5 py-12 sm:px-8 sm:py-16 lg:px-14 lg:py-20">
      <div className="mx-auto grid max-w-[1440px] gap-5 md:grid-cols-[1.15fr_0.85fr] md:items-end md:gap-12">
        <div>
          <span className="home-section-label"><i>SHABA</i> / {t(eyebrow)}</span>
          <h1 className="mt-4 max-w-4xl text-4xl font-semibold leading-[0.98] tracking-[-0.06em] sm:text-6xl lg:text-7xl">{t(title)}</h1>
        </div>
        <p className="max-w-xl text-sm leading-7 text-forest/65 sm:text-base sm:leading-8">{t(copy)}</p>
      </div>
    </section>
  );
}

export function ShopPage() {
  const { t } = useTranslation();
  const { products, loading } = useProducts();
  const [audience, setAudience] = useState<"All" | "Women" | "Men">("All");
  const [category, setCategory] = useState("All pieces");
  const [productColumns, setProductColumns] = useState<2 | 3 | 4>(4);
  const [mobileColumns, setMobileColumns] = useState<1 | 2>(2);
  const storefrontProducts = products.filter((product) => product.published !== false);
  const audienceProducts = audience === "All" ? storefrontProducts : storefrontProducts.filter((product) => product.audience.includes(audience));
  const categories = ["All pieces", ...Array.from(new Set(audienceProducts.map((product) => product.category)))];
  const visibleProducts = category === "All pieces" ? audienceProducts : audienceProducts.filter((product) => product.category === category);
  const mobileGridClass = mobileColumns === 1 ? "grid-cols-1" : "grid-cols-2";
  const desktopGridClass = productColumns === 2
    ? "sm:grid-cols-2"
    : productColumns === 3
      ? "sm:grid-cols-3"
      : "sm:grid-cols-4";

  const selectAudience = (value: "All" | "Women" | "Men") => {
    setAudience(value);
    setCategory("All pieces");
  };

  return (
    <main>
      <section className="px-5 pb-24 pt-14 sm:px-8 lg:px-14 lg:pb-32 lg:pt-20">
        <div className="mx-auto max-w-[1440px]">
          <div className="product-section-heading mb-10 flex flex-col justify-between gap-8 sm:flex-row sm:items-end">
            <div>
              <span className="eyebrow text-brass">SHABA <span aria-hidden="true">/</span> The collection</span>
              <h3 className="mt-4 font-serif text-3xl text-forest sm:text-3xl">{audience === "All" ? t("The collection") : `${t(audience)} ${t("collection")}`} - {t(category)}</h3>
            </div>
            <div className="flex flex-wrap items-center gap-7">
              <div className="flex items-center gap-2 sm:hidden" aria-label="Products per row on mobile">
                <span className="mr-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-forest/50">{t("View")}</span>
                {([1, 2] as const).map((columns) => (
                  <button
                    aria-label={`Show ${columns} product${columns > 1 ? "s" : ""} per row`}
                    aria-pressed={mobileColumns === columns}
                    className={`view-option ${mobileColumns === columns ? "view-option-active" : ""}`}
                    key={columns}
                    onClick={() => setMobileColumns(columns)}
                  >
                    <GridViewIcon columns={columns} />
                  </button>
                ))}
              </div>
              <div className="hidden items-center gap-2 sm:flex" aria-label="Products per row on desktop">
                <span className="mr-2 text-[9px] font-semibold uppercase tracking-[0.18em] text-forest/50">{t("View")}</span>
                {([2, 3, 4] as const).map((columns) => (
                  <button
                    aria-label={`Show ${columns} products per row`}
                    aria-pressed={productColumns === columns}
                    className={`view-option ${productColumns === columns ? "view-option-active" : ""}`}
                    key={columns}
                    onClick={() => setProductColumns(columns)}
                  >
                    <GridViewIcon columns={columns} />
                  </button>
                ))}
              </div>
              <div className="flex gap-2" aria-label="Filter by audience">
                {(["All", "Women", "Men"] as const).map((item) => (
                  <button
                    aria-pressed={audience === item}
                    className={`audience-button ${audience === item ? "audience-button-active" : ""}`}
                    key={item}
                    onClick={() => selectAudience(item)}
                  >
                    <strong>{item === "All" ? "All pieces" : item}</strong>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="collection-tabs mb-10 lg:mb-14">
            {categories.map((item) => (
              <button
                className={`collection-tab ${category === item ? "collection-tab-active" : ""}`}
                key={item}
                onClick={() => setCategory(item)}
              >
                <span>{t(item)}</span>
                <small>{item === "All pieces" ? audienceProducts.length : audienceProducts.filter((product) => product.category === item).length}</small>
              </button>
            ))}
          </div>
          {loading && <p className="mb-8 text-center text-xs uppercase tracking-[0.18em] text-forest/50">{t("Loading collection...")}</p>}
          {!loading && <div className={`grid ${mobileGridClass} ${desktopGridClass} gap-x-5 gap-y-12`}>
            {visibleProducts.map((product) => (
              <ProductCard key={product.slug} product={product} />
            ))}
          </div>}
          {!loading && !visibleProducts.length && (
            <div className="py-20 text-center">
              <h2 className="font-serif text-3xl">{t("No pieces in this selection.")}</h2>
              <p className="mt-4 text-sm text-forest/60">{t("Choose another audience or category to continue browsing.")}</p>
            </div>
          )}
        </div>
      </section>
      <section className="shop-clothing-note mx-5 mb-12 mt-0 flex flex-col justify-between gap-5 border-y border-forest/15 py-8 sm:mx-8 sm:mb-16 sm:flex-row sm:items-center lg:mx-auto lg:mb-20 lg:max-w-[1440px] lg:px-14">
        <div className="max-w-2xl">
          <span className="eyebrow text-brass">{t("The SHABA wardrobe")}</span>
          <h2 className="mt-2 font-serif text-2xl tracking-[-.03em] sm:text-3xl">{t("Clothing for your own kind of day.")}</h2>
          <p className="mt-2 max-w-xl text-xs leading-6 text-forest/60">{t("Find locally made pieces, or book an in-person fitting for a garment made to your measurements.")}</p>
        </div>
        <Link className="inline-flex min-h-11 shrink-0 items-center justify-between gap-5 border-b border-forest/45 pb-1 text-[9px] font-semibold uppercase tracking-[.14em] text-forest transition hover:border-brass hover:text-brass" to="/book-measurement">{t("Book a fitting")} <Arrow /></Link>
      </section>
    </main>
  );
}

export function ProductDetailPage() {
  const { t, language } = useTranslation();
  const { products: catalogProducts } = useProducts();
  const { slug } = useParams();
  const [productResult, setProductResult] = useState<{ slug: string; product: Product | null } | null>(null);
  const [activeImage, setActiveImage] = useState("");
  const [added, setAdded] = useState(false);
  const [selectedSize, setSelectedSize] = useState("");
  const hasProductResult = productResult !== null && productResult.slug === slug;
  const product = hasProductResult ? productResult.product : null;

  useEffect(() => {
    if (!slug) return;
    let active = true;
    setProductResult(null);
    setSelectedSize("");
    setAdded(false);
    getProduct(slug).then((item) => {
      if (active) {
        setProductResult({ slug, product: item });
        const sizes = normalizeProductSizes(item?.sizes);
        setSelectedSize(sizes.length === 1 ? sizes[0] : "");
        setActiveImage(item?.image ?? "");
      }
    });
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (product?.slug) void trackStoreEvent("product_view", { productSlug: product.slug });
  }, [product?.slug]);

  useEffect(() => {
    if (!product) return;
    applySeo({
      title: `${t(product.name)} | Shaba Crafts`,
      description: `${t(product.description)} Handmade in Burundi and designed for everyday wear and craftsmanship.`,
      path: `/products/${product.slug}`,
      image: product.image,
    }, language);
  }, [product?.slug, language]);

  if (!product) {
    return hasProductResult ? <NotFoundPage /> : (
      <main aria-label="Loading product" className="grid min-h-[65vh] place-items-center bg-sand px-5">
        <p className="text-xs uppercase tracking-[0.18em] text-forest/55">{t("Loading product...")}</p>
      </main>
    );
  }

  const galleryImages = [...new Set([product.image, ...(product.images ?? [])].filter(Boolean))];
  const availableSizes = normalizeProductSizes(product.sizes);
  const displayedImage = galleryImages.includes(activeImage) ? activeImage : product.image;
  const isMadeToMeasure = Boolean(product.customMadeToMeasure);
  const relatedProducts = catalogProducts
    .filter((item) => item.published !== false && item.slug !== product.slug && item.category.toLocaleLowerCase() === product.category.toLocaleLowerCase())
    .slice(0, 4);
  const fallbackRelatedProducts = relatedProducts.length >= 4 ? relatedProducts : [
    ...relatedProducts,
    ...catalogProducts.filter((item) => item.published !== false && item.slug !== product.slug && !relatedProducts.some((related) => related.slug === item.slug)),
  ].slice(0, 4);

  return (
    <main>
      <section className="product-detail-page grid bg-sand lg:grid-cols-[1.05fr_0.95fr]">
        <div className="product-detail-gallery relative p-3 sm:p-5 lg:p-8">
          <Link className="product-back-link absolute left-6 top-6 z-10 inline-flex items-center gap-2 bg-sand/90 px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-forest transition-colors hover:bg-forest hover:text-sand sm:left-8 sm:top-8" to="/shop">
            <svg aria-hidden="true" className="size-4 rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
              <path d="M5 12h14m-5-5 5 5-5 5" />
            </svg>
            Back to collection
          </Link>
          <img alt={t(product.name)} className="product-detail-main-image aspect-[4/5] max-h-[78vh] w-full object-cover" src={displayedImage} />
          {galleryImages.length > 0 && <div aria-label={t(`${t(product.name)} images`)} className="product-thumbnails mt-3 flex gap-2 overflow-x-auto pb-1 sm:mt-4 sm:gap-3" role="group">
            {galleryImages.map((image, index) => (
              <button
                aria-label={t(`Show ${t(product.name)} image ${index + 1}`)}
                aria-pressed={displayedImage === image}
                className={`product-thumbnail size-[4.25rem] shrink-0 overflow-hidden sm:size-20 ${displayedImage === image ? "product-thumbnail-active" : ""}`}
                key={`${image}-${index}`}
                onClick={() => setActiveImage(image)}
                type="button"
              >
                <img alt="" className="size-full object-cover" loading="lazy" src={image} />
              </button>
            ))}
          </div>}
        </div>
        <div className="product-detail-copy-wrap flex items-start px-6 py-10 sm:px-12 sm:py-14 lg:sticky lg:top-24 lg:min-h-[calc(100vh-6rem)] lg:items-center lg:px-16 xl:px-24">
          <div className="product-detail-copy w-full max-w-lg">
            <span className="home-section-label text-brass">{t(product.category)} <span aria-hidden="true">/</span> SHABA, BURUNDI</span>
            <h3 className="mt-4 max-w-xl text-5xl font-medium leading-[0.96] tracking-[-0.06em] sm:text-6xl lg:text-7xl">{t(product.name)}</h3>
            <p className="product-detail-price mt-5 text-lg font-medium tracking-[-0.02em]">{product.price}</p>
            <p className="mt-6 max-w-md text-sm leading-7 text-forest/65">{product.description}</p>
            <div className="product-size-picker mt-7 py-5">
              <div className="flex items-center justify-between gap-3"><p className="text-[10px] font-semibold uppercase tracking-[0.18em]">{isMadeToMeasure ? "Starting size" : "Choose size"}</p>{isMadeToMeasure && <span className="text-[9px] uppercase tracking-[.12em] text-brass">Custom fitting available</span>}</div>
              <div className="mt-4 flex flex-wrap gap-2">
                {availableSizes.map((size) => (
                  <button
                    aria-pressed={selectedSize === size}
                    className={`min-w-11 rounded-full border px-4 py-3 text-xs transition-colors ${selectedSize === size ? "border-forest bg-forest text-sand" : "border-forest/25 hover:bg-forest hover:text-sand"}`}
                    key={size}
                    onClick={() => { setSelectedSize(size); setAdded(false); }}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </div>
            {isMadeToMeasure && <section className="product-tailoring-panel mt-6 border-y border-forest/15 py-5 sm:py-6">
              <span className="eyebrow text-brass">Made for your measurements</span><h4 className="mt-3 font-serif text-2xl tracking-[-.03em]">A considered fit, made with you.</h4><p className="mt-3 text-xs leading-6 text-forest/65">Choose a starting size or book an in-person fitting. Our team will take your measurements, discuss the silhouette and confirm final details before making your garment.</p>
              <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2">{product.fabric && <p><b className="block text-[9px] uppercase tracking-[.12em]">Fabric & care</b><span className="mt-1 block text-forest/60">{product.fabric}</span></p>}{product.fit && <p><b className="block text-[9px] uppercase tracking-[.12em]">Fit</b><span className="mt-1 block text-forest/60">{product.fit}</span></p>}{product.tailoringDetails && <p className="sm:col-span-2"><b className="block text-[9px] uppercase tracking-[.12em]">Tailoring</b><span className="mt-1 block text-forest/60">{product.tailoringDetails}</span></p>}{product.leadTime && <p><b className="block text-[9px] uppercase tracking-[.12em]">Making time</b><span className="mt-1 block text-forest/60">{product.leadTime}</span></p>}</div>
              <Link className="mt-5 inline-flex w-full items-center justify-between rounded-full border border-forest/25 px-5 py-3 text-[9px] font-semibold uppercase tracking-[.13em] transition hover:bg-forest hover:text-sand" to={`/book-measurement?product=${encodeURIComponent(product.slug)}&name=${encodeURIComponent(product.name)}`}>Book a measurement appointment <Arrow /></Link>
              <details className="mt-4 border-t border-forest/10 pt-4"><summary className="cursor-pointer text-[9px] font-semibold uppercase tracking-[.13em]">What happens at your fitting?</summary><ol className="mt-3 list-decimal space-y-2 pl-4 text-xs leading-5 text-forest/60"><li>Bring or wear comfortable clothes that allow easy fitting.</li><li>We discuss the style, fabric and the way you want it to fit.</li><li>Our team takes the measurements needed for this garment in person.</li><li>We confirm the design, price and making time with you before production.</li></ol></details>
            </section>}
            <button className="mt-6 flex min-h-14 w-full max-w-md items-center justify-between bg-forest px-6 text-xs font-semibold uppercase tracking-[0.16em] text-sand transition-colors hover:bg-gold hover:text-forest disabled:cursor-not-allowed disabled:opacity-45" disabled={!selectedSize} onClick={() => { addCartItem(product, selectedSize); void trackStoreEvent("add_to_cart", { productSlug: product.slug }); setAdded(true); }}>
              <span>{added ? "Added to your bag" : selectedSize ? "Add to bag" : "Select a size"}</span>
              <Arrow />
            </button>
            <div className="product-detail-meta mt-8 grid max-w-md grid-cols-2 gap-5 pt-5 text-[10px] leading-5 text-forest/60">
              <p><strong className="mb-1 block text-[9px] font-semibold uppercase tracking-[0.14em] text-forest/80">{t("Collection")}</strong>{t(product.category)}</p>
              <p><strong className="mb-1 block text-[9px] font-semibold uppercase tracking-[0.14em] text-forest/80">Made in</strong>Bujumbura, Burundi</p>
            </div>
          </div>
        </div>
      </section>
      {fallbackRelatedProducts.length > 0 && <section aria-labelledby="related-products-heading" className="px-5 py-14 sm:px-8 sm:py-20 lg:px-14 lg:py-24">
        <div className="mx-auto max-w-[1440px]">
          <div className="mb-7 flex items-end justify-between gap-5 sm:mb-9">
            <div>
              <span className="home-minimal-label">{t("The collection")}</span>
              <h2 id="related-products-heading" className="mt-2 text-3xl font-medium tracking-[-0.05em]">{t("You may also like")}</h2>
            </div>
            <Link className="home-minimal-all hidden sm:inline-flex" to="/shop">{t("View all pieces")} <Arrow /></Link>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-2 sm:gap-x-5 sm:gap-y-10 lg:grid-cols-4">
            {fallbackRelatedProducts.map((relatedProduct) => <ProductCard key={relatedProduct.slug} product={relatedProduct} />)}
          </div>
          <Link className="home-minimal-all mt-7 sm:hidden" to="/shop">{t("View all pieces")} <Arrow /></Link>
        </div>
      </section>}
      <section className="product-note-banner px-5 py-16 text-sand sm:px-8 lg:px-14 lg:py-20">
        <div className="mx-auto grid max-w-[1440px] gap-10 lg:grid-cols-2">
          <h2 className="text-4xl font-semibold tracking-[-0.05em] sm:text-5xl">{t("Made here. Made to become yours.")}</h2>
          <p className="max-w-xl text-sm leading-7 text-sand/75">{t("Every SHABA piece is made in Burundi with care, character, and the intention to be part of your everyday.")}</p>
        </div>
      </section>
    </main>
  );
}

export function StoryPage() {
  const { t } = useTranslation();
  const [story, setStory] = useState(defaultStoryContent);
  const [storyLoaded, setStoryLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    const loadStory = async () => {
      try {
        const content = await storeContentApi.storyContent();
        if (active && content) setStory({ ...defaultStoryContent, ...content });
      } catch {
        // Keep the default story content available when the content API is unavailable.
      } finally {
        if (active) setStoryLoaded(true);
      }
    };
    void loadStory();
    const refresh = window.setInterval(loadStory, 30_000);
    return () => {
      active = false;
      window.clearInterval(refresh);
    };
  }, []);

  return (
    <main>
      <PageIntro eyebrow={story.eyebrow} title={story.title} copy={story.intro} />
      <section className="grid lg:grid-cols-2">
        {storyLoaded && story.image ? <img alt="Green hills overlooking a lake in Burundi" className="min-h-[520px] size-full object-cover lg:min-h-[760px]" src={story.image} /> : <div aria-hidden="true" className="min-h-[520px] bg-forest/10 lg:min-h-[760px]" />}
        <div className="flex items-center px-7 py-20 sm:px-14 lg:px-20">
          <div className="max-w-xl">
            <span className="eyebrow text-brass">{t("Designed from home")}</span>
            <h2 className="mt-6 font-serif text-5xl leading-tight">{story.secondaryTitle}</h2>
            <p className="mt-7 text-sm leading-8 text-forest/65">{story.secondaryCopy}</p>
            <p className="mt-5 text-sm leading-8 text-forest/65">{story.secondaryCopyTwo}</p>
          </div>
        </div>
      </section>
      <section className="story-values px-5 py-16 text-sand sm:px-8 lg:px-14 lg:py-24">
        <div className="mx-auto grid max-w-[1440px] gap-12 lg:grid-cols-[0.8fr_1.2fr]">
          <span className="eyebrow text-gold">{t("What guides us")}</span>
          <div>
            <h2 className="font-serif text-5xl leading-tight sm:text-6xl">{story.valuesTitle}</h2>
            <div className="mt-12 grid gap-8 border-t border-sand/20 pt-8 sm:grid-cols-3">
              {["01", "02", "03"].map((number) => (
                <div key={number}><span className="text-xs text-gold">{number}</span><p className="mt-4 font-serif text-2xl">{number === "01" ? "Dignified work" : number === "02" ? "Material honesty" : "Lasting relevance"}</p></div>
              ))}
            </div>
          </div>
        </div>
      </section>
      <section className="story-future px-5 py-16 sm:px-8 lg:px-14 lg:py-24">
        <div className="mx-auto grid max-w-[1440px] items-center gap-14 lg:grid-cols-2">
          <div><span className="eyebrow text-brass">{t("Looking forward")}</span><h2 className="mt-5 font-serif text-5xl">{story.futureTitle}</h2></div>
          <p className="text-sm leading-8 text-forest/65">{story.futureCopy}</p>
        </div>
      </section>
    </main>
  );
}

export function MeasurementAppointmentPage() {
  const { t } = useTranslation();
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const submitAppointment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setSubmitting(true); setError("");
    const form = new FormData(event.currentTarget);
    const appointmentQuery = new URLSearchParams(window.location.search);
    const productSlug = appointmentQuery.get("product") ?? "";
    const productName = appointmentQuery.get("name") ?? productSlug;
    const appointment = { name: String(form.get("name") ?? "").trim(), phone: String(form.get("phone") ?? "").trim(), email: String(form.get("email") ?? "").trim(), preferredDate: String(form.get("date") ?? ""), preferredTime: String(form.get("time") ?? ""), service: String(form.get("service") ?? ""), productSlug, productName, notes: String(form.get("notes") ?? "").trim() };
    try {
      const saved = await createMeasurementAppointment(appointment);
      const message = [t("Hello SHABA, I requested a clothing measurement appointment."), `${t("Reference:")} ${saved.id}`, productName ? `${t("Garment:")} ${productName}` : "", `${t("Name:")} ${appointment.name}`, `${t("Phone:")} ${appointment.phone}`, appointment.email ? `${t("Email:")} ${appointment.email}` : "", `${t("Service:")} ${t(appointment.service)}`, `${t("Preferred date:")} ${appointment.preferredDate}`, `${t("Preferred time:")} ${appointment.preferredTime}`, appointment.notes ? `${t("Notes:")} ${appointment.notes}` : ""].filter(Boolean).join("\n");
      const url = `${SHABA_BRAND.whatsappHref}?text=${encodeURIComponent(message)}`;
      const whatsappWindow = window.open(url, "_blank", "noopener,noreferrer");
      if (!whatsappWindow) window.location.href = url;
      setSubmitted(true);
    } catch { setError(t("Unable to save your appointment request. Please try again.")); }
    finally { setSubmitting(false); }
  };
  return <main>
    <PageIntro eyebrow="Clothing / SHABA" title="Made to fit you." copy="Book a personal fitting to explore a garment, take measurements, and find the right fit. Choose a preferred time and our team will confirm availability." />
    <section className="measurement-booking-section px-5 py-12 sm:px-8 sm:py-16 lg:px-14 lg:py-20"><div className="mx-auto grid max-w-[1200px] gap-8 lg:grid-cols-[.85fr_1.15fr] lg:gap-16">
      <div className="measurement-booking-aside"><span className="eyebrow text-brass">A personal fitting</span><h2 className="mt-5 max-w-md font-serif text-4xl leading-[1.05] tracking-[-.04em] sm:text-5xl">Your fit starts with a conversation.</h2><p className="mt-5 text-sm leading-7 text-forest/60">Tell us what you have in mind, then meet the SHABA team in Bujumbura. Your measurements are taken privately during your visit; please don't include body measurements in this online request.</p><p className="mt-6 text-sm leading-7 text-forest/60">Your selected date and time are preferences. We'll contact you to confirm availability.</p></div>
      {submitted ? <div className="measurement-booking-form self-start p-6 text-sand sm:p-9"><span className="eyebrow text-gold">Request received</span><h2 className="mt-4 font-serif text-3xl">Thank you.</h2><p className="mt-4 text-sm leading-7 text-sand/70">Your appointment request has been saved. Review the details in WhatsApp and send the message so our team can confirm a time with you.</p><Link className="underlined-link mt-7" to="/shop">{t("Explore the collection")} <Arrow /></Link></div> : <form className="measurement-booking-form p-5 text-sand sm:p-8" onSubmit={submitAppointment}>
        <h2 className="font-serif text-3xl">Request a measurement visit</h2><p className="mt-3 text-xs leading-6 text-sand/65">Pick a preferred date and time. This is a request; our team will confirm availability.</p>{new URLSearchParams(window.location.search).get("product") && <p className="mt-5 rounded-xl border border-sand/15 p-4 text-xs text-sand/70">Appointment for: <strong className="text-sand">{new URLSearchParams(window.location.search).get("name") ?? new URLSearchParams(window.location.search).get("product")}</strong></p>}
        <div className="mt-6 grid gap-x-5 sm:grid-cols-2"><ContactField label="Name" name="name" type="text"/><ContactField label="Phone" name="phone" type="tel"/><label className="mt-6 block text-[10px] font-semibold uppercase tracking-[0.16em]">Email <input className="mt-2 w-full border-b border-sand/25 bg-transparent py-3 text-sm normal-case tracking-normal outline-none focus:border-gold" name="email" type="email"/></label><label className="mt-6 block text-[10px] font-semibold uppercase tracking-[0.16em]">Service<select className="mt-2 w-full rounded-xl border border-sand/20 bg-forest p-4 text-sm normal-case tracking-normal" name="service" required><option value="">Choose a service</option><option>Custom clothing measurement</option><option>Fitting or alteration</option><option>Custom clothing consultation</option></select></label><label className="mt-6 block text-[10px] font-semibold uppercase tracking-[0.16em]">Preferred date<input className="mt-2 w-full rounded-xl border border-sand/20 bg-transparent p-4 text-sm normal-case tracking-normal [color-scheme:dark]" min={new Date().toISOString().slice(0, 10)} name="date" required type="date"/></label><label className="mt-6 block text-[10px] font-semibold uppercase tracking-[0.16em]">Preferred time<input className="mt-2 w-full rounded-xl border border-sand/20 bg-transparent p-4 text-sm normal-case tracking-normal [color-scheme:dark]" name="time" required type="time"/></label></div>
        <label className="mt-6 block text-[10px] font-semibold uppercase tracking-[0.16em]">What would you like made?<textarea className="mt-2 min-h-28 w-full rounded-xl border border-sand/20 bg-transparent p-4 text-sm normal-case tracking-normal outline-none focus:border-gold" name="notes" maxLength={500} placeholder="Share a garment idea or fitting notes. Do not include measurements."/></label><button className="mt-7 inline-flex w-full items-center justify-between rounded-full bg-gold px-7 py-4 text-xs font-semibold uppercase tracking-[0.16em] text-forest disabled:opacity-60" disabled={submitting}>{submitting ? "Saving request..." : "Request appointment"}<Arrow/></button>{error && <p role="alert" className="mt-4 text-sm text-amber-200">{error}</p>}
      </form>}
    </div></section>
  </main>;
}
export function ContactPage() {
  const { t } = useTranslation();
  return (
    <main>
      <PageIntro eyebrow="Contact" title="Let's continue the conversation." copy="Questions about handmade fashion from Burundi, an order, care, or a possible collaboration? Reach the Shaba Crafts team in Bujumbura." />
      <section className="px-5 py-20 sm:px-8 lg:px-14 lg:py-28">
        <div className="mx-auto grid max-w-[1200px] gap-16 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <span className="eyebrow text-brass">Find us</span>
            <div className="mt-8 space-y-7 text-sm leading-7">
              <div><strong className="block font-serif text-2xl">Bujumbura</strong><span className="text-forest/55">Burundi - Visits by appointment</span></div>
              <div><strong className="block">WhatsApp</strong><a className="text-forest/60 hover:text-forest" href={SHABA_BRAND.whatsappHref} rel="noreferrer" target="_blank">{SHABA_BRAND.contactNumber}</a></div>
              <div><strong className="block">Email</strong><a className="text-forest/60 hover:text-forest" href={`mailto:${SHABA_BRAND.email}`}>{SHABA_BRAND.email}</a></div>
            </div>
          </div>
          <form className="contact-form p-7 text-sand sm:p-10" onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const message = `${t("Hello SHABA,")}\n\n${t("Name:")} ${form.get("name")}\n${t("Email:")} ${form.get("email")}\n${t("Subject:")} ${form.get("subject")}\n\n${form.get("message")}`;
            window.open(`${SHABA_BRAND.whatsappHref}?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
          }}>
            <h2 className="font-serif text-4xl">Send a note</h2>
            <div className="mt-8 grid gap-6 sm:grid-cols-2">
              <ContactField label="Name" name="name" type="text" />
              <ContactField label="Email" name="email" type="email" />
            </div>
            <ContactField label="Subject" name="subject" type="text" />
            <label className="mt-6 block text-[10px] font-semibold uppercase tracking-[0.16em]">Message<textarea className="mt-2 min-h-40 w-full rounded-xl border border-sand/20 bg-transparent p-4 text-sm normal-case tracking-normal outline-none focus:border-gold" name="message" required /></label>
            <button className="mt-7 inline-flex rounded-full bg-gold px-7 py-4 text-xs font-semibold uppercase tracking-[0.16em] text-forest">Continue on WhatsApp</button>
          </form>
        </div>
      </section>
    </main>
  );
}

function ContactField({ label, name, type }: { label: string; name: string; type: string }) {
  const { t } = useLanguage();
  return <label className="mt-6 block text-[10px] font-semibold uppercase tracking-[0.16em]">{t(label)}<input className="mt-2 w-full border-b border-sand/25 bg-transparent py-3 text-sm normal-case tracking-normal outline-none focus:border-gold" name={name} required type={type} /></label>;
}

export function RefundPolicyPage() {
  const { t, language } = useTranslation();
  const processCopy = language === "fr"
    ? `Contactez-nous à ${SHABA_BRAND.email} ou au ${SHABA_BRAND.contactNumber}. Indiquez-nous si le problème concerne la coupe, la taille ou l'état du produit. Organisez le retour de l'article à notre boutique ; les frais de retour ou de transport sont à la charge du client. Après réception et inspection du produit, vous pourrez choisir un échange ou un remboursement.`
    : `Contact us at ${SHABA_BRAND.email} or ${SHABA_BRAND.contactNumber}. Let us know whether the issue concerns fit, size, or the condition of the product. Arrange for the item to be returned to our shop; return or transport costs are covered by the customer. Once we receive and inspect the product, you can choose between an exchange or a refund.`;
  const sections = [
    ["Returns", "If you're not satisfied with your purchase, you can return or exchange it within 24 hours of receiving it."],
    ["Eligibility", "The item must be unused, unworn, and in its original condition, with all tags and packaging intact. Returns must be requested within 24 hours of delivery or pickup. Proof of purchase, such as a receipt or order confirmation, is required."],
    ["Process", processCopy],
    ["Exclusions", "Items showing signs of wear or damage caused after delivery cannot be returned. Custom or personalised items may not be eligible for return unless defective."],
  ];
  return (
    <main>
      <PageIntro eyebrow="Customer care" title="Return & Exchange Policy" copy="At SHABA, we take pride in the care and craftsmanship behind every product we make. Each piece is made by hand and carefully checked before it reaches you. But if your order doesn't fit as expected or arrives in less-than-perfect condition, we'll be glad to help you return or exchange it." />
      <section className="px-5 py-20 sm:px-8 lg:px-14 lg:py-28">
        <div className="mx-auto max-w-4xl divide-y divide-forest/15">
          {sections.map(([title, copy], index) => (
            <div className="grid gap-6 py-10 sm:grid-cols-[80px_1fr_2fr]" key={title}>
              <span className="text-xs text-gold">0{index + 1}</span>
              <h2 className="font-serif text-3xl">{t(title)}</h2>
              <p className="text-sm leading-8 text-forest/65">{index === 2 ? copy : t(copy)}</p>
            </div>
          ))}
          <div className="pt-10">
            <a className="button" href={SHABA_BRAND.whatsappHref} rel="noreferrer" target="_blank">{t("Request a return")} <Arrow /></a>
          </div>
        </div>
      </section>
    </main>
  );
}

export function CartPage() {
  const { t } = useTranslation();
  const [items, setItems] = useState<CartItem[]>(getCart);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [orderSaveWarning, setOrderSaveWarning] = useState("");
  const [savedOrderId, setSavedOrderId] = useState("");
  const [checkout, setCheckout] = useState({ name: "", phone: "", fulfillment: "Pickup in Bujumbura", area: "", note: "" });
  const totalValue = items.reduce((sum, item) => sum + Number(item.product.price.replace(/\D/g, "")) * item.quantity, 0);
  const total = `${new Intl.NumberFormat("en-US").format(totalValue)} BIF`;

  const submitOrder = async (event: React.FormEvent) => {
    event.preventDefault();
    void trackStoreEvent("checkout_start");
    setCheckoutError("");
    setOrderSaveWarning("");
    setSubmitting(true);
    const whatsappWindow = window.open("about:blank", "_blank");
    const productLines = items.map((item) => [
      `- ${item.product.name} - ${t("Size")} ${item.size} x ${item.quantity} - ${item.product.price}`,
      `  ${item.product.image}`,
    ].join("\n")).join("\n");
    let orderId = "";
    try {
      const order = await createOrder(items.map((item) => ({
        slug: item.product.slug,
        name: item.product.name,
        quantity: item.quantity,
        size: item.size,
        price: item.product.price,
        image: item.product.image,
      })), total, {
        ...checkout,
        fulfillment: checkout.fulfillment === "Delivery" ? "delivery" : "pickup",
      });
      orderId = order.id;
    } catch { /* WhatsApp checkout remains available if order persistence fails. */ }

    const message = [
      t("Hello SHABA, I would like to place this order:"),
      orderId ? `${t("Order reference:")} ${orderId}` : t("Order reference: WhatsApp checkout"),
      "",
      productLines,
      "",
      `${t("Total:")} ${total}`,
      `${t("Name:")} ${checkout.name}`,
      `${t("Phone:")} ${checkout.phone}`,
      `${t("Fulfillment:")} ${t(checkout.fulfillment)}`,
      checkout.area ? `${t("Delivery area:")} ${checkout.area}` : "",
      checkout.note ? `${t("Note:")} ${checkout.note}` : "",
    ].filter(Boolean).join("\n");
    const whatsappUrl = `${SHABA_BRAND.whatsappHref}?text=${encodeURIComponent(message)}`;

    try {
      if (whatsappWindow) {
        whatsappWindow.location.href = whatsappUrl;
      } else {
        window.location.href = whatsappUrl;
      }
      if (orderId) {
        clearCart();
        setItems([]);
        setSavedOrderId(orderId);
      } else {
        setOrderSaveWarning(t("WhatsApp was opened, but the order could not be saved to the dashboard. Send the WhatsApp message to complete your request."));
      }
      setSubmitted(true);
    } catch {
      whatsappWindow?.close();
      setCheckoutError(t("We couldn't open WhatsApp. Please check that WhatsApp is available and try again."));
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <main className="flex min-h-[65vh] items-center justify-center px-5 py-20 text-center">
        <div className="max-w-xl">
          <span className="eyebrow text-gold">WhatsApp checkout</span>
          <h1 className="mt-5 font-serif text-5xl">{t("One last step.")}</h1>
          <p className="mt-6 text-sm leading-7 text-forest/60">{t("Your order details are ready in WhatsApp. Review the message and tap Send to place your order with SHABA.")}</p>
          {savedOrderId && <p className="mt-4 text-xs text-forest/55">Order reference: {savedOrderId}</p>}
          {orderSaveWarning && <p className="mt-5 border border-brass/30 bg-brass/10 p-4 text-left text-xs leading-6 text-brass">{orderSaveWarning}</p>}
          <Link className="underlined-link mt-8" to="/shop">{t("Continue exploring")} <Arrow /></Link>
        </div>
      </main>
    );
  }

  if (items.length) {
    return (
      <main className="px-5 py-16 sm:px-8 lg:px-14 lg:py-24">
        <div className="mx-auto max-w-5xl">
          <span className="eyebrow text-brass">{t("Your bag")}</span>
          <h1 className="mt-4 font-serif text-5xl">{t("Selected pieces.")}</h1>
          <div className="mt-10 divide-y divide-forest/15 border-y border-forest/15">
            {items.map((item) => (
              <div className="grid grid-cols-[88px_1fr_auto] items-center gap-5 py-5" key={`${item.product.slug}-${item.size}`}>
                <img alt="" className="aspect-square size-full object-cover" src={item.product.image} />
                <div>
                  <h2 className="font-serif text-xl">{item.product.name}</h2>
                  <p className="mt-1 text-xs text-forest/55">{t("Size")} {item.size}</p>
                  <div className="mt-3 flex items-center gap-3">
                    <button aria-label={t(`Decrease ${t(item.product.name)} quantity`)} className="grid size-7 place-items-center rounded-full border border-forest/20" onClick={() => { updateCartItem(item.product.slug, item.size, item.quantity - 1); setItems(getCart()); }}>-</button>
                    <span className="text-xs">{item.quantity}</span>
                    <button aria-label={t(`Increase ${t(item.product.name)} quantity`)} className="grid size-7 place-items-center rounded-full border border-forest/20" onClick={() => { updateCartItem(item.product.slug, item.size, item.quantity + 1); setItems(getCart()); }}>+</button>
                    <button className="ml-2 text-[10px] uppercase tracking-[0.12em] text-brass underline underline-offset-4" onClick={() => { removeCartItem(item.product.slug, item.size); setItems(getCart()); }}>{t("Remove")}</button>
                  </div>
                </div>
                <strong className="text-sm">{item.product.price}</strong>
              </div>
            ))}
          </div>
          <form className="ml-auto mt-8 max-w-xl" onSubmit={submitOrder}>
            <div className="flex justify-between border-b border-forest/15 pb-5"><span>Total</span><strong>{total}</strong></div>
            <h2 className="mt-8 font-serif text-3xl">{t("Checkout details")}</h2>
            <p className="mt-2 text-xs leading-5 text-forest/50">{t("Your name, phone, fulfillment, and order details are saved to the order dashboard and included in the WhatsApp message.")}</p>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <CheckoutField label="Name" value={checkout.name} onChange={(name) => setCheckout({ ...checkout, name })} />
              <CheckoutField label="Phone" type="tel" value={checkout.phone} onChange={(phone) => setCheckout({ ...checkout, phone })} />
            </div>
            <label className="mt-4 block text-[10px] font-semibold uppercase tracking-[0.14em]">{t("Fulfillment")}
              <select className="mt-2 w-full rounded-xl border border-forest/15 bg-transparent p-4 text-sm" onChange={(event) => setCheckout({ ...checkout, fulfillment: event.target.value })} value={checkout.fulfillment}>
                <option>{t("Pickup in Bujumbura")}</option><option value="Delivery">{t("Delivery")}</option>
              </select>
            </label>
            {checkout.fulfillment === "Delivery" && <CheckoutField label="Delivery area" value={checkout.area} onChange={(area) => setCheckout({ ...checkout, area })} />}
            <label className="mt-4 block text-[10px] font-semibold uppercase tracking-[0.14em]">{t("Order note")}
              <textarea className="mt-2 min-h-24 w-full rounded-xl border border-forest/15 bg-transparent p-4 text-sm normal-case tracking-normal" onChange={(event) => setCheckout({ ...checkout, note: event.target.value })} value={checkout.note} />
            </label>
            <button className="mt-6 flex w-full items-center justify-between rounded-full bg-forest px-7 py-4 text-xs font-semibold uppercase tracking-[0.16em] text-sand hover:bg-gold hover:text-forest" disabled={submitting}>
              {submitting ? t("Preparing WhatsApp...") : t("Checkout on WhatsApp")} <Arrow />
            </button>
            {checkoutError && <p className="mt-4 text-center text-xs leading-5 text-brass">{checkoutError}</p>}
            <p className="mt-4 text-center text-[10px] leading-5 text-forest/45">{t("The WhatsApp message includes product details and public image links. Websites cannot automatically attach image files to WhatsApp messages.")}</p>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-[65vh] items-center justify-center px-5 py-20 text-center">
      <div className="max-w-xl">
        <span className="eyebrow text-brass">{t("Your bag")}</span>
        <h1 className="mt-5 font-serif text-5xl">{t("Your bag is waiting.")}</h1>
        <p className="mt-6 text-sm leading-7 text-forest/60">{t("You have not added any pieces yet. Explore the collection and find something made to travel with you.")}</p>
        <Link className="button mt-9" to="/shop">{t("Explore the collection")} <Arrow /></Link>
      </div>
    </main>
  );
}

function CheckoutField({ label, value, onChange, type = "text" }: { label: string; value: string; onChange: (value: string) => void; type?: string }) {
  const { t } = useLanguage();
  return <label className="mt-4 block text-[10px] font-semibold uppercase tracking-[0.14em]">{t(label)}<input className="mt-2 w-full rounded-xl border border-forest/15 bg-transparent p-4 text-sm normal-case tracking-normal" onChange={(event) => onChange(event.target.value)} required type={type} value={value} /></label>;
}

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <main className="flex min-h-[65vh] items-center justify-center px-5 py-20 text-center">
      <div>
        <span className="eyebrow text-brass">404</span>
        <h1 className="mt-5 font-serif text-5xl">{t("This path ends here.")}</h1>
        <Link className="underlined-link mt-8" to="/">{t("Return home")} <Arrow /></Link>
      </div>
    </main>
  );
}



