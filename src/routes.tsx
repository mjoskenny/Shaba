import { createBrowserRouter, isRouteErrorResponse, Link, useRouteError } from "react-router";
import { lazy, Suspense, type ComponentType } from "react";
const HomePage = lazy(() => import("./pages/HomePage"));
const ModernAdminPage = lazy(() => import("./pages/ModernAdminPage"));
const CartPage = lazy(() => import("./pages/StorePages").then((pages) => ({ default: pages.CartPage })));
const ContactPage = lazy(() => import("./pages/StorePages").then((pages) => ({ default: pages.ContactPage })));
const MeasurementAppointmentPage = lazy(() => import("./pages/StorePages").then((pages) => ({ default: pages.MeasurementAppointmentPage })));
const NotFoundPage = lazy(() => import("./pages/StorePages").then((pages) => ({ default: pages.NotFoundPage })));
const ProductDetailPage = lazy(() => import("./pages/StorePages").then((pages) => ({ default: pages.ProductDetailPage })));
const RefundPolicyPage = lazy(() => import("./pages/StorePages").then((pages) => ({ default: pages.RefundPolicyPage })));
const ShopPage = lazy(() => import("./pages/StorePages").then((pages) => ({ default: pages.ShopPage })));
const SiteLayout = lazy(() => import("./pages/StorePages").then((pages) => ({ default: pages.SiteLayout })));
const StoryPage = lazy(() => import("./pages/StorePages").then((pages) => ({ default: pages.StoryPage })));

const withSuspense = (Component: ComponentType) => function SuspenseRoute() {
  return <Suspense fallback={<div className="grid min-h-screen place-items-center text-sm text-[#17231f]/50">Loading...</div>}><Component /></Suspense>;
};

function RouteErrorPage() {
  const error = useRouteError();
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error ? error.message : "An unexpected error occurred.";
  return <main className="grid min-h-screen place-items-center bg-sand px-6 text-center text-forest"><section className="max-w-lg"><p className="text-xs font-semibold uppercase tracking-[.2em] text-brass">SHABA</p><h1 className="mt-4 font-serif text-4xl">This page could not be loaded.</h1><p className="mt-4 text-sm leading-6 text-forest/60">Please refresh the page and try again.</p><details className="mt-5 text-left text-xs text-forest/45"><summary className="cursor-pointer">Technical details</summary><pre className="mt-2 whitespace-pre-wrap break-words">{message}</pre></details><Link className="button mt-7" to="/">Return home</Link></section></main>;
}

export const router = createBrowserRouter([
  { path: "/admin", Component: withSuspense(ModernAdminPage), errorElement: <RouteErrorPage /> },
  {
    Component: withSuspense(SiteLayout),
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, Component: withSuspense(HomePage) },
      { path: "shop", Component: withSuspense(ShopPage) },
      { path: "products/:slug", Component: withSuspense(ProductDetailPage) },
      { path: "story", Component: withSuspense(StoryPage) },
      { path: "contact", Component: withSuspense(ContactPage) },
      { path: "refund-policy", Component: withSuspense(RefundPolicyPage) },
      { path: "cart", Component: withSuspense(CartPage) },
      { path: "book-measurement", Component: withSuspense(MeasurementAppointmentPage) },
      { path: "*", Component: withSuspense(NotFoundPage) },
    ],
  },
]);
