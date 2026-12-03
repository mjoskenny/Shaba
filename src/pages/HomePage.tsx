import { useEffect, useState } from "react";
import { Link } from "react-router";
import ProductCard from "../components/ProductCard";
import { useProducts } from "../hooks/useProducts";
import { storeContentApi } from "../lib/api";
import type { SiteMediaSection } from "../lib/site-content";
import { useLanguage } from "../lib/i18n";

const Arrow = () => (
  <svg aria-hidden="true" className="size-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
    <path d="M5 12h14m-5-5 5 5-5 5" />
  </svg>
);

const GridViewIcon = ({ columns }: { columns: 1 | 2 | 3 | 4 }) => (
  <span aria-hidden="true" className={`grid-view-icon grid-view-icon-${columns}`}>
    {Array.from({ length: columns * 2 }, (_, index) => <i key={index} />)}
  </span>
);

export default function HomePage() {
  const { t } = useLanguage();
  const { products, loading: productsLoading } = useProducts();
  const [siteMedia, setSiteMedia] = useState<Awaited<ReturnType<typeof storeContentApi.siteMedia>>>([]);
  const [siteMediaLoaded, setSiteMediaLoaded] = useState(false);
  const [newsletterSubmitted, setNewsletterSubmitted] = useState(false);
  const [productColumns, setProductColumns] = useState<2 | 3 | 4>(3);
  const [mobileColumns, setMobileColumns] = useState<1 | 2>(2);
  const [activeCategory, setActiveCategory] = useState("All pieces");
  const [audience, setAudience] = useState<"All" | "Women" | "Men">("All");

  const isSafeImage = (value: string | undefined) => typeof value === "string" && value.trim().length > 0 && !/images\.unsplash\.com|source\.unsplash\.com|placeholder/i.test(value);

  useEffect(() => {
    const elements = document.querySelectorAll<HTMLElement>("[data-reveal]");
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-revealed");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [activeCategory, audience]);

  useEffect(() => {
    let active = true;
    const loadMedia = async () => {
      try {
        const items = await storeContentApi.siteMedia();
        const cleanedItems = items.filter((item) => item.section === "feature-intro" || item.section === "feature-note" || (item.mediaType === "video" ? Boolean(item.video?.trim()) : isSafeImage(item.image)));
        if (active) {
          if (cleanedItems.length) setSiteMedia(cleanedItems);
          setSiteMediaLoaded(true);
        }
      } catch {
        if (active) {
          setSiteMediaLoaded(true);
        }
      }
    };
    void loadMedia();
    const refresh = window.setInterval(loadMedia, 30_000);
    return () => {
      active = false;
      window.clearInterval(refresh);
    };
  }, []);

  const audienceProducts = products.filter((product) => product.published !== false && (audience === "All" || product.audience.includes(audience)));
  const categories = Array.from(new Set(audienceProducts.map((product) => product.category)));
  const visibleProducts = activeCategory === "All pieces"
    ? audienceProducts
    : audienceProducts.filter((product) => product.category === activeCategory);
  const sectionContent = (section: SiteMediaSection) => [...siteMedia].reverse().find((item) => item.section === section);
  const sectionImage = (section: SiteMediaSection) => {
    const item = sectionContent(section);
    return item?.mediaType !== "video" ? item?.image : undefined;
  };
  const heroMedia = siteMedia.find((item) => item.section === "hero");
  const heroImage = heroMedia?.mediaType === "video" ? undefined : heroMedia?.image;
  const womenAudienceImage = sectionImage("audience-women");
  const menAudienceImage = sectionImage("audience-men");
  const mainFeatureImage = sectionImage("feature-main");
  const secondaryFeatureImage = sectionImage("feature-secondary");
  const campaignImage = sectionImage("campaign");
  const readyWardrobeImage = sectionImage("wardrobe-ready");
  const fittingWardrobeImage = sectionImage("wardrobe-fitting");
  const readyWardrobe = sectionContent("wardrobe-ready");
  const fittingWardrobe = sectionContent("wardrobe-fitting");
  const featureIntro = sectionContent("feature-intro");
  const featureNote = sectionContent("feature-note");
  const mainFeature = sectionContent("feature-main");
  const secondaryFeature = sectionContent("feature-secondary");
  const womenAudience = sectionContent("audience-women");
  const menAudience = sectionContent("audience-men");

  const selectAudience = (nextAudience: "All" | "Women" | "Men", navigateToCollection = false) => {
    setAudience(nextAudience);
    setActiveCategory("All pieces");
    if (navigateToCollection) window.setTimeout(() => document.getElementById("collection")?.scrollIntoView({ behavior: "smooth" }), 30);
  };

  const selectCategory = (category: string) => {
    setActiveCategory(category);
    window.setTimeout(() => document.getElementById("collection")?.scrollIntoView({ behavior: "smooth" }), 30);
  };

  return (
    <main className="home-page overflow-hidden bg-sand text-forest">
      <section className="home-minimal-hero relative isolate flex min-h-[760px] items-end overflow-hidden text-sand sm:min-h-[740px] lg:min-h-[min(780px,calc(100vh-3rem))]">
        {siteMediaLoaded && heroMedia?.mediaType === "video" && heroMedia.video && <video
          aria-label="SHABA homepage campaign"
          autoPlay
          className="absolute inset-0 -z-20 size-full object-cover object-center"
          loop
          muted
          playsInline
          poster={heroMedia.image || undefined}
          src={heroMedia.video}
        />}
        {siteMediaLoaded && heroImage && <img
          alt={heroMedia?.alt || "A considered look at contemporary African fashion"}
          className="absolute inset-0 -z-20 size-full object-cover object-center"
          src={heroImage}
        />}
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-forest/75 via-forest/25 to-transparent" />
        <div className="mx-auto w-full max-w-[1440px] px-5 pb-14 pt-40 sm:px-8 sm:pb-20 lg:px-14 lg:pb-24">
          <span className="home-minimal-kicker">{t(heroMedia?.label || "SHABA CRAFTS - CRAFTED WITH INTENTION")}</span>
          <h1 className="mt-6 max-w-4xl font-serif text-5xl font-medium leading-[0.94] tracking-[-0.055em] sm:text-7xl lg:text-[3.6rem]">
            {t(heroMedia?.heading || "SHABA, in every detail.")}
          </h1>
          <p className="mt-5 max-w-md text-sm leading-6 text-sand/75 sm:text-base sm:leading-7">{t(heroMedia?.copy || "Clothing and everyday pieces shaped by local hands and a life of your own.")}</p>
          <Link className="home-minimal-cta mt-8" to={heroMedia?.href || "/shop"}>{t(heroMedia?.ctaLabel || "Explore the collection")} <Arrow /></Link>
        </div>
        <span className="absolute bottom-6 right-5 hidden text-[9px] uppercase tracking-[0.18em] text-sand/75 sm:block lg:right-14">Bujumbura - 2026</span>
      </section>

      <section aria-label="The SHABA difference" className="home-promise-section">
        <div className="home-promise-marquee">
          <div className="home-promise-track">
            {[
            ["Made in Burundi", "Designed and made close to home"],
            ["Made with care", "Considered details, every time"],
            ["Wear it your way", "Clothing and pieces for everyday"],
            ["Here to help", "Personal service from our team"],
            ].map(([title, detail], index) => (
              <div className="home-promise-item" key={title}><span className="home-promise-mark">0{index + 1}</span><span className="home-promise-copy"><strong>{t(title)}</strong><span>{t(detail)}</span></span><i aria-hidden="true" className="home-promise-separator"/></div>
            ))}
            {[
            ["Made in Burundi", "Designed and made close to home"],
            ["Made with care", "Considered details, every time"],
            ["Wear it your way", "Clothing and pieces for everyday"],
            ["Here to help", "Personal service from our team"],
            ].map(([title, detail], index) => (
              <div aria-hidden="true" className="home-promise-item" key={`copy-${title}`}><span className="home-promise-mark">0{index + 1}</span><span className="home-promise-copy"><strong>{t(title)}</strong><span>{t(detail)}</span></span><i className="home-promise-separator"/></div>
            ))}
          </div>
        </div>
      </section>

      <section className="home-story-intro px-5 pb-14 sm:px-8 sm:pb-20 lg:px-14 lg:pb-24">
        <div className="home-story-panel mx-auto max-w-[1440px]">
          <div className="home-story-heading"><span className="home-story-kicker"><i/> {t("THE SHABA STORY")}</span><h2 className="mt-6 max-w-xl font-serif text-4xl leading-[1.04] tracking-[-.045em] sm:text-5xl lg:text-6xl">{t("Craft with character.")}</h2></div>
          <div className="home-story-copy"><p className="max-w-2xl text-base leading-7 text-forest/75 sm:text-lg sm:leading-8">{t("Our point of view begins with Burundi's creativity and craft. We make clothing and everyday pieces with thoughtful detail, a personal touch, and room for you to make each one your own.")}</p><div className="mt-8 flex flex-wrap items-center justify-between gap-5 border-t border-forest/15 pt-5"><span className="text-[9px] uppercase tracking-[.16em] text-forest/45">{t("Made with care - Worn your way")}</span><Link className="home-story-link" to="/story">{t("Discover our story")} <Arrow/></Link></div></div>
        </div>
      </section>

      <section aria-label="Shop for women or men" className="home-audience-section px-5 pb-14 sm:px-8 sm:pb-20 lg:px-14">
        <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5">
          {(["Women", "Men"] as const).map((item, index) => {
            const placement = index === 0 ? womenAudience : menAudience;
            return (
            <button
              aria-pressed={audience === item}
              className={`home-audience-card group relative aspect-[1.25] overflow-hidden text-left text-sand sm:aspect-[1.42] ${audience === item ? "home-audience-card-active" : ""}`}
              key={item}
              onClick={() => selectAudience(item, true)}
            >
              {siteMediaLoaded && (index === 0 ? womenAudienceImage : menAudienceImage) && <img
                alt={placement?.alt || ""}
                className="absolute inset-0 size-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                src={index === 0 ? womenAudienceImage : menAudienceImage}
              />}
              <span className="absolute inset-0 bg-gradient-to-t from-forest/80 via-forest/10 to-forest/5" />
              <span className="absolute left-5 top-5 text-[8px] font-medium uppercase tracking-[.18em] text-sand/75 sm:left-7 sm:top-7">{placement?.label || `SHABA COLLECTION - 0${index + 1}`}</span>
              <span className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-3 sm:bottom-8 sm:left-7 sm:right-7">
                <span><span className="block font-serif text-4xl tracking-[-0.04em] sm:text-6xl">{placement?.title || item}</span><span className="mt-2 block text-[9px] uppercase tracking-[.14em] text-sand/75">{placement?.subtitle || "Pieces with a point of view"}</span></span>
                <span aria-hidden="true" className="home-audience-arrow grid size-10 place-items-center rounded-full border border-sand/70 sm:size-12"><Arrow /></span>
              </span>
            </button>
          );})}
        </div>
      </section>

      <section id="collection" className="home-minimal-products px-5 py-14 sm:px-8 sm:py-20 lg:px-14 lg:py-24">
        <div className="mx-auto max-w-[1440px]">
          <div className="mb-7 flex flex-col justify-between gap-5 sm:flex-row sm:items-end sm:mb-9">
            <div>
              <span className="home-minimal-label">{t("The collection")}</span>
              <h3 className="mt-2 text-3xl font-medium tracking-[-0.05em] sm:text-3xl">{t("New and considered")}</h3>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 sm:justify-end">
              <div aria-label="Filter by category" className="home-minimal-filters flex max-w-[70vw] gap-1 overflow-x-auto sm:max-w-none">
                {["All pieces", ...categories].map((category) => (
                  <button
                    aria-pressed={activeCategory === category}
                    className="home-minimal-filter"
                    key={category}
                    onClick={() => setActiveCategory(category)}
                  >
                    {category}
                  </button>
                ))}
              </div>
              <Link className="home-minimal-all hidden sm:inline-flex" to="/shop">{t("View all")} <Arrow /></Link>
            </div>
          </div>

          <div className="home-minimal-tools mb-6 flex items-center justify-between">
            <span className="text-[10px] uppercase tracking-[0.14em] text-forest/55">{audience === "All" ? t("All pieces") : t(audience)} - {visibleProducts.length} {t("pieces")}</span>
            <div className="flex items-center gap-1">
              <div className="flex items-center gap-1 sm:hidden" aria-label="Products per row on mobile">
                {([1, 2] as const).map((columns) => (
                  <button aria-label={`Show ${columns} products per row`} aria-pressed={mobileColumns === columns} className={`view-option ${mobileColumns === columns ? "view-option-active" : ""}`} key={columns} onClick={() => setMobileColumns(columns)}>
                    <GridViewIcon columns={columns} />
                  </button>
                ))}
              </div>
              <div className="hidden items-center gap-1 sm:flex" aria-label="Products per row on desktop">
                {([2, 3, 4] as const).map((columns) => (
                  <button aria-label={`Show ${columns} products per row`} aria-pressed={productColumns === columns} className={`view-option ${productColumns === columns ? "view-option-active" : ""}`} key={columns} onClick={() => setProductColumns(columns)}>
                    <GridViewIcon columns={columns} />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {productsLoading && <p className="py-10 text-center text-xs uppercase tracking-[0.18em] text-forest/50">{t("Loading collection...")}</p>}
          {!productsLoading && <div className={`grid gap-x-3 gap-y-8 sm:grid-cols-2 sm:gap-x-5 sm:gap-y-10 ${mobileColumns === 1 ? "grid-cols-1" : "grid-cols-2"} ${productColumns === 2 ? "lg:grid-cols-2" : productColumns === 3 ? "lg:grid-cols-3" : "lg:grid-cols-4"}`}>
            {visibleProducts.map((product) => <ProductCard key={product.slug} product={product} />)}
          </div>}
          {!productsLoading && !visibleProducts.length && <p className="py-16 text-center text-sm text-forest/55">{t("More pieces coming soon.")}</p>}
          <Link className="home-minimal-all mt-7 sm:hidden" to="/shop">{t("View all pieces")} <Arrow /></Link>
        </div>
      </section>

      <section aria-label="SHABA clothing" className="home-clothing-editorial px-5 py-14 sm:px-8 sm:py-20 lg:px-14 lg:py-24">
        <div className="mx-auto grid max-w-[1440px] gap-8 lg:grid-cols-[.8fr_1.2fr] lg:items-end">
          <div><span className="home-minimal-label">{readyWardrobe?.label || "The SHABA wardrobe"}</span><h2 className="mt-3 max-w-xl text-4xl font-medium leading-[.98] tracking-[-.06em] sm:text-6xl">{t(readyWardrobe?.heading || "Clothing, made to fit your life.")}</h2><p className="mt-5 max-w-md text-sm leading-7 text-forest/60">{t(readyWardrobe?.copy || "Explore ready-to-wear pieces or meet with our team to create a garment shaped around your measurements.")}</p></div>
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-5">
            <Link to={readyWardrobe?.href || "/shop"} className="home-clothing-choice group relative min-h-56 overflow-hidden bg-forest text-left text-sand sm:min-h-72">{readyWardrobeImage && <img alt={readyWardrobe?.alt || "SHABA ready-to-wear clothing"} className="absolute inset-0 size-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" src={readyWardrobeImage}/>}<span className="absolute inset-0 bg-gradient-to-t from-forest/85 via-forest/25 to-transparent"/><span className="absolute bottom-6 left-6 right-6"><span className="text-[9px] uppercase tracking-[.16em] text-sand/65">{readyWardrobe?.subtitle || "The collection"}</span><span className="mt-2 block font-serif text-3xl">{t(readyWardrobe?.title || "Ready to wear")}</span><span className="mt-4 inline-flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[.14em]">{t(readyWardrobe?.ctaLabel || "Explore clothing")} <Arrow/></span></span></Link>
            <Link to={fittingWardrobe?.href || "/book-measurement"} className="home-clothing-choice home-clothing-measure group relative flex min-h-56 flex-col justify-between overflow-hidden p-6 text-sand sm:min-h-72 sm:p-8">{fittingWardrobeImage && <img alt={fittingWardrobe?.alt || "SHABA made-to-measure clothing"} className="absolute inset-0 size-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" src={fittingWardrobeImage}/>}<span className="absolute inset-0 bg-gradient-to-t from-forest/75 via-forest/10 to-transparent"/><span className="home-minimal-label relative">{t(fittingWardrobe?.subtitle || "Made to measure")}</span><span className="relative"><span className="block max-w-xs font-serif text-3xl leading-tight sm:text-4xl">{t(fittingWardrobe?.title || "A personal fitting, from the first stitch.")}</span><span className="mt-5 inline-flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[.14em]">{t(fittingWardrobe?.ctaLabel || "Book your visit")} <Arrow/></span></span></Link>
          </div>
        </div>
      </section>

      <section aria-label="Explore SHABA" className="home-feature-edits px-5 py-12 sm:px-8 sm:py-16 lg:px-14 lg:py-20">
        <div className="mx-auto max-w-[1440px]">
          <div className="mb-6 flex items-end justify-between gap-5 sm:mb-8">
            <div>
              <span className="home-minimal-label">{t(featureIntro?.label || "Made for real life")}</span>
              <h2 className="mt-2 text-3xl font-medium tracking-[-0.05em] sm:text-5xl">{t(featureIntro?.title || "Find your SHABA")}</h2>
            </div>
            <span className="hidden text-[9px] uppercase tracking-[0.16em] text-forest/50 sm:block">{featureIntro?.subtitle || "Clothing - Everyday pieces"}</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-[1.25fr_0.75fr] sm:gap-5">
            <Link className="home-feature-tile group relative min-h-[280px] overflow-hidden bg-forest text-sand sm:min-h-[440px]" to={mainFeature?.href || "/shop"}>
              {siteMediaLoaded && mainFeatureImage && <img alt={mainFeature?.alt || "Contemporary clothing in warm natural tones"} className="absolute inset-0 size-full object-cover transition-transform duration-700 group-hover:scale-[1.03]" src={mainFeatureImage} />}
              <span className="absolute inset-0 bg-gradient-to-t from-forest/75 via-forest/10 to-transparent" />
              <span className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4 sm:bottom-8 sm:left-8 sm:right-8">
                <span>
                  <span className="block text-[9px] uppercase tracking-[0.18em] text-sand/75">{mainFeature?.subtitle || "01 / The wardrobe"}</span>
                  <span className="mt-2 block text-3xl font-medium tracking-[-0.05em] sm:text-5xl">{t(mainFeature?.title || "Clothing, with character.")}</span>
                </span>
                <span aria-hidden="true" className="home-feature-arrow grid size-10 shrink-0 place-items-center rounded-full border border-sand/70 sm:size-12"><Arrow /></span>
              </span>
            </Link>
            <div className="grid gap-3 sm:gap-5">
              <Link className="home-feature-tile group relative min-h-[190px] overflow-hidden bg-brass text-sand sm:min-h-0" to={secondaryFeature?.href || "/shop"}>
                {siteMediaLoaded && secondaryFeatureImage && <img alt={secondaryFeature?.alt || "A considered leather accessory"} className="absolute inset-0 size-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" src={secondaryFeatureImage} />}
                <span className="absolute inset-0 bg-gradient-to-t from-forest/75 via-transparent to-transparent" />
                <span className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-3 sm:bottom-6 sm:left-6 sm:right-6">
                  <span><span className="block text-[9px] uppercase tracking-[0.18em] text-sand/75">{secondaryFeature?.subtitle || "02 / Carry well"}</span><span className="mt-1 block text-2xl font-medium tracking-[-0.04em] sm:text-3xl">{t(secondaryFeature?.title || "Everyday pieces")}</span></span>
                  <span aria-hidden="true" className="home-feature-arrow grid size-9 shrink-0 place-items-center rounded-full border border-sand/70"><Arrow /></span>
                </span>
              </Link>
              <Link className="home-feature-note flex min-h-[150px] flex-col items-start justify-between gap-4 p-5 sm:min-h-0 sm:p-7" to={featureNote?.href || "/story"}>
                <span><span className="home-minimal-label">{featureNote?.label || "Bujumbura, Burundi"}</span><span className="mt-2 block max-w-xs text-xl font-medium leading-tight tracking-[-0.04em] sm:text-2xl">{t(featureNote?.title || "A local point of view, made to travel.")}</span></span>
                <span className="home-minimal-cta inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.16em] text-forest">
                  {t(featureNote?.ctaLabel || "Our story")} <Arrow />
                </span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section aria-label="SHABA newsletter" className="home-newsletter-banner px-5 py-12 sm:px-8 sm:py-16 lg:px-14">
        <div className="mx-auto max-w-[1440px]">
          <div className="relative mx-auto max-w-[880px] overflow-hidden rounded-[1.75rem] border border-forest/10 bg-[#f9f5f0]/95 p-5 shadow-[0_18px_50px_rgba(23,37,30,0.08)] backdrop-blur-sm sm:p-7">
            <div className="grid gap-5 lg:grid-cols-[1fr_auto] lg:items-center">
              <div>
                <span className="home-minimal-label text-forest/65">{t("A note from SHABA")}</span>
                <h2 className="mt-3 max-w-xl text-2xl font-medium leading-tight tracking-[-0.05em] text-forest sm:text-4xl">{t("Good things, now and then.")}</h2>
              </div>
              <div className="flex w-full max-w-[430px] items-stretch">
                <form className="flex w-full flex-col gap-2 rounded-2xl border border-forest/10 bg-white/90 p-2 shadow-[0_6px_16px_rgba(23,37,30,0.04)] sm:flex-row sm:items-center sm:rounded-full" onSubmit={(event) => { event.preventDefault(); setNewsletterSubmitted(true); }}>
                  <input aria-label={t("Email address")} className="min-h-11 min-w-0 flex-1 bg-transparent px-3 py-2.5 text-sm text-forest outline-none placeholder:text-forest/45" placeholder={t("Your email address")} required type="email" />
                  <button aria-label="Subscribe to SHABA updates" className="min-h-11 w-full shrink-0 rounded-xl border border-[#b68c52]/40 bg-[#b68c52] px-5 py-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-white transition duration-200 hover:bg-[#a57d46] sm:w-auto sm:min-w-[150px] sm:rounded-full" type="submit">{newsletterSubmitted ? t("Thank you") : t("Join us")}</button>
                </form>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

