import { useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router';

import { Toaster } from 'sonner';
import { AnimatePresence, motion } from 'framer-motion';

import { PosAppSplash } from '@client/features/pos/PosAppSplash';
import {
  isPosOrderEditorPath,
  posCatalogQueryOptions,
  warmPickerImages,
} from '@client/features/pos/pos-catalog-query';
import { rememberedPosTheme } from '@client/features/pos/pos-skin';
import { PwaUpdatePrompt } from '@client/features/pwa/PwaUpdatePrompt';
import { appBootstrapQueryOptions } from '@client/features/bootstrap/app-bootstrap';
import { ApiError } from '@client/lib/api';
import { registerPushNotificationSoundListener } from '@client/lib/sound';

import type { AppBootstrapSurface } from '@contracts/app-bootstrap';

const OwnerPortalPage = lazy(async () => {
  const module = await import('@client/features/owner/OwnerPortalPage');
  return { default: module.OwnerPortalPage };
});

const LoginPage = lazy(async () => {
  const module = await import('@client/features/auth/LoginPage');
  return { default: module.LoginPage };
});

const DeviceActivationPage = lazy(async () => {
  const module = await import('@client/features/auth/DeviceActivationPage');
  return { default: module.DeviceActivationPage };
});

const PlatformAccessPage = lazy(async () => {
  const module = await import('@client/features/auth/PlatformAccessPage');
  return { default: module.PlatformAccessPage };
});

type StaffPosPortalModule = typeof import('@client/features/pos/StaffPosPortalPage');
type StaffPosAreasModule = typeof import('@client/features/pos/StaffPosAreasPage');

let staffPosPortalModule: StaffPosPortalModule | null = null;
let staffPosAreasModule: StaffPosAreasModule | null = null;
let staffPosPortalPagePromise: Promise<StaffPosPortalModule> | null = null;
let staffPosAreasPagePromise: Promise<StaffPosAreasModule> | null = null;

function loadStaffPosPortalPage() {
  staffPosPortalPagePromise ??= import('@client/features/pos/StaffPosPortalPage').then(
    (module) => {
      staffPosPortalModule = module;
      return module;
    },
    (error: unknown) => {
      // Let the next attempt fetch again instead of replaying a failed download.
      staffPosPortalPagePromise = null;
      throw error;
    },
  );
  return staffPosPortalPagePromise;
}

function loadStaffPosAreasPage() {
  staffPosAreasPagePromise ??= import('@client/features/pos/StaffPosAreasPage').then(
    (module) => {
      staffPosAreasModule = module;
      return module;
    },
    (error: unknown) => {
      // Let the next attempt fetch again instead of replaying a failed download.
      staffPosAreasPagePromise = null;
      throw error;
    },
  );
  return staffPosAreasPagePromise;
}

let festiveLayerPreloaded = false;

/** A device that last showed a festive theme fetches that layer alongside the POS chunks. */
function preloadFestiveLayer() {
  if (festiveLayerPreloaded || rememberedPosTheme() === 'default') return;
  festiveLayerPreloaded = true;
  void import('@client/features/pos/PosFestiveLayer').catch(() => {
    festiveLayerPreloaded = false;
  });
}

let realtimeProviderPromise: Promise<typeof import('@client/realtime/RealtimeProvider')> | null =
  null;
let realtimeProviderModule: typeof import('@client/realtime/RealtimeProvider') | null = null;

/** Both POS screens need it, so it loads alongside whichever screen opens first. */
function loadRealtimeProvider() {
  realtimeProviderPromise ??= import('@client/realtime/RealtimeProvider').then((module) => {
    realtimeProviderModule = module;
    return module;
  });
  return realtimeProviderPromise;
}

const ORDER_SCREEN_PRELOAD_DELAY_MS = 1_500;

function preloadOrderScreenWhenIdle() {
  if (staffPosPortalPagePromise) return;
  window.setTimeout(() => {
    const schedule =
      window.requestIdleCallback ??
      ((callback: IdleRequestCallback) => window.setTimeout(callback, 0));
    schedule(() => void loadStaffPosPortalPage().catch(() => undefined), { timeout: 5_000 });
  }, ORDER_SCREEN_PRELOAD_DELAY_MS);
}

const surfaceReadyPromises = new Map<AppBootstrapSurface, Promise<unknown>>();

/** Same promise for the same surface on every render: StaffPosRoute's effect depends on it. */
function preloadStaffPosSurface(surface: AppBootstrapSurface) {
  preloadFestiveLayer();
  let ready = surfaceReadyPromises.get(surface);
  if (!ready) {
    const page = surface === 'areas' ? loadStaffPosAreasPage() : loadStaffPosPortalPage();
    ready = Promise.all([page, loadRealtimeProvider()]);
    // A failed load must be retryable on the next render.
    ready.catch(() => surfaceReadyPromises.delete(surface));
    surfaceReadyPromises.set(surface, ready);
  }
  return ready;
}

function posBootstrapSurface(pathname: string): AppBootstrapSurface {
  return pathname === '/pos' || pathname === '/pos/' || pathname === '/pos/areas'
    ? 'areas'
    : 'shell';
}

function StaffPosRoute() {
  const location = useLocation();
  const queryClient = useQueryClient();
  const surface = posBootstrapSurface(location.pathname);
  const hasWarmAreasBootstrap = Boolean(queryClient.getQueryData(['app-bootstrap', 'areas']));
  const querySurface = surface === 'shell' && hasWarmAreasBootstrap ? 'areas' : surface;
  const bootstrap = useQuery(appBootstrapQueryOptions(queryClient, querySurface));
  const permissions = bootstrap.data?.pos?.context.permissions;
  const shouldWarmCatalog =
    isPosOrderEditorPath(location.pathname) &&
    (permissions?.includes('order.create') || permissions?.includes('order.manage'));
  useEffect(() => {
    if (!shouldWarmCatalog) return;
    let active = true;
    void queryClient
      .fetchQuery(posCatalogQueryOptions)
      .then((products) => {
        if (active) warmPickerImages(products, location.search);
      })
      .catch(() => {
        // The editor handles errors and exposes a retry action.
      });
    return () => {
      active = false;
    };
  }, [queryClient, shouldWarmCatalog, location.search]);
  const [, setSurfaceModuleVersion] = useState(0);
  const [surfaceLoadError, setSurfaceLoadError] = useState<Error | null>(null);
  const surfaceModulePromise = preloadStaffPosSurface(surface);
  const hasTableTransition = Boolean(
    (location.state as { transitionTableId?: string } | null)?.transitionTableId,
  );
  /*
   * Returning to the table list, or opening a table (it zooms in itself), shows the new screen
   * fully opaque at once while the old one fades out on top of it. Fading both at the same time
   * let the page background show through halfway, which read as a flash.
   */
  const enterInstantly = surface === 'areas' || hasTableTransition;
  const SurfacePage =
    surface === 'areas'
      ? staffPosAreasModule?.StaffPosAreasPage
      : staffPosPortalModule?.StaffPosPortalPage;
  const RealtimeProvider = realtimeProviderModule?.RealtimeProvider;

  useEffect(() => {
    let cancelled = false;
    setSurfaceLoadError(null);

    void surfaceModulePromise
      .then(() => {
        // A POS opened straight on a table still returns to the list without a loading splash.
        if (surface === 'shell') void loadStaffPosAreasPage().catch(() => undefined);
        // The table list opens first; fetch the order screen while the cashier looks at it,
        // so the first table tap does not wait for its chunk and stylesheet.
        if (surface === 'areas') preloadOrderScreenWhenIdle();
        if (!cancelled) setSurfaceModuleVersion((version) => version + 1);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setSurfaceLoadError(
            error instanceof Error ? error : new Error('Không thể tải giao diện POS.'),
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [surface, surfaceModulePromise]);

  if (!bootstrap.data && bootstrap.error) {
    if (
      (bootstrap.error instanceof ApiError && bootstrap.error.status === 401) ||
      bootstrap.error.message.includes('Phiên đăng nhập không hợp lệ') ||
      bootstrap.error.message.includes('Vui lòng đăng nhập')
    ) {
      return <Navigate to="/?tab=employee&authError=SESSION_EXPIRED" replace />;
    }
    return (
      <div className="pos-app-splash" role="alert">
        <div className="pos-app-splash__content">
          <strong>Chưa thể tải dữ liệu POS</strong>
          <div className="pos-app-splash__message">
            {bootstrap.error instanceof Error
              ? bootstrap.error.message
              : 'Không thể kết nối máy chủ.'}
          </div>
          <button
            type="button"
            onClick={() => void bootstrap.refetch()}
            style={{
              marginTop: 16,
              padding: '8px 20px',
              borderRadius: 8,
              background: '#0975f7',
              color: '#fff',
              border: 'none',
              cursor: 'pointer',
              fontWeight: 600,
            }}
          >
            Thử lại
          </button>
        </div>
      </div>
    );
  }

  if (surfaceLoadError) {
    return (
      <div className="pos-app-splash" role="alert">
        <div className="pos-app-splash__content">
          <strong>Chưa thể tải giao diện POS</strong>
          <div className="pos-app-splash__message">{surfaceLoadError.message}</div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              marginTop: 16,
              padding: '8px 20px',
              borderRadius: 8,
              background: '#0975f7',
              color: '#fff',
              border: 'none',
              cursor: 'pointer',
              fontWeight: 600,
            }}
          >
            Tải lại ứng dụng
          </button>
        </div>
      </div>
    );
  }

  if (bootstrap.isLoading || !bootstrap.data || !SurfacePage || !RealtimeProvider) {
    return <PosAppSplash message="Đang nạp dữ liệu POS..." />;
  }

  if (bootstrap.data.auth.actor?.kind !== 'EMPLOYEE' || !bootstrap.data.pos) {
    return <Navigate to="/?tab=employee&authError=SESSION_EXPIRED" replace />;
  }

  const startupProps = {
    bootstrap: bootstrap.data,
    bootstrapError: null,
    bootstrapLoading: false,
    retryBootstrap: () => void bootstrap.refetch(),
  };

  // Above the keyed transition: switching between the table list and an order keeps one
  // realtime connection instead of closing it and waiting for a new leader lease.
  return (
    <RealtimeProvider>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={surface === 'areas' ? 'areas-screen' : 'portal-screen'}
          className="staff-pos-surface-wrapper"
          initial={{ opacity: enterInstantly ? 1 : 0 }}
          animate={{
            opacity: 1,
            transition: { duration: enterInstantly ? 0 : 0.14 },
          }}
          exit={{ opacity: 0, transition: { duration: 0.12 } }}
        >
          <SurfacePage {...startupProps} />
        </motion.div>
      </AnimatePresence>
    </RealtimeProvider>
  );
}

const GuestOrderPage = lazy(async () => {
  const module = await import('@client/features/guest/GuestOrderPage');
  return { default: module.GuestOrderPage };
});

const SuperAdminPage = lazy(async () => {
  const module = await import('@client/features/platform/SuperAdminPage');
  return { default: module.SuperAdminPage };
});

const NotFoundPage = lazy(async () => {
  const module = await import('@client/features/auth/LoginPage');
  return { default: module.NotFoundPage };
});

function LogoutCallbackRoute() {
  const [searchParams] = useSearchParams();
  const target =
    searchParams.get('target') || searchParams.get('returnTo') || '/?tab=owner&loggedOut=1';
  return <Navigate to={target} replace />;
}

export function App() {
  useEffect(() => {
    return registerPushNotificationSoundListener();
  }, []);

  return (
    <>
      <PwaUpdatePrompt />
      <Toaster
        position="top-right"
        richColors
        closeButton
        duration={3500}
        mobileOffset={{
          top: 'calc(62px + env(safe-area-inset-top, 0px))',
          left: '16px',
          right: '16px',
        }}
      />
      <Suspense fallback={<PosAppSplash />}>
        <Routes>
          <Route path="/" element={<LoginPage />} />
          <Route path="/logout-callback" element={<LogoutCallbackRoute />} />
          <Route path="/logout" element={<Navigate to="/?tab=owner&loggedOut=1" replace />} />
          <Route path="/owner/login" element={<Navigate to="/?tab=owner" replace />} />
          <Route path="/device-activation" element={<DeviceActivationPage />} />
          <Route path="/pos/login" element={<Navigate to="/?tab=employee" replace />} />
          <Route path="/platform/login" element={<PlatformAccessPage />} />
          <Route path="/owner/*" element={<OwnerPortalPage />} />
          <Route path="/pos/*" element={<StaffPosRoute />} />
          <Route path="/q/:token" element={<GuestOrderPage />} />
          <Route path="/platform/*" element={<SuperAdminPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </>
  );
}
