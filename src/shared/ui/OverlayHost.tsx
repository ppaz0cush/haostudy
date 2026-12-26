import { Menu } from '@base-ui/react/menu';
import { Popover } from '@base-ui/react/popover';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { ErrorBoundary } from './ErrorBoundary';
import { MENU_POPUP } from './menu-look';
import { MenuEntries } from './MenuEntries';
import { closeOverlay, useOverlays } from './overlays';
import { ProgressDialog } from './ProgressDialog';

/** Renders the shared menu, popover, confirmation and progress. Mounted once, next to the app. */
export function OverlayHost() {
  const { menu, popover, confirm, progress } = useOverlays();
  return (
    <>
      {menu && (
        <Menu.Root
          key={menu.key}
          open
          modal={false}
          onOpenChange={(open) => !open && closeOverlay(menu.key)}
        >
          <Menu.Portal>
            <Menu.Positioner
              anchor={menu.place}
              side="bottom"
              align="start"
              sideOffset={menu.gap}
              className="z-50"
            >
              <Menu.Popup
                data-overlay
                // A popover opened from the menu has taken the focus already.
                finalFocus={() => useOverlays.getState().popover === null}
                className={MENU_POPUP}
              >
                <MenuEntries entries={menu.entries} />
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      )}
      {popover && (
        <Popover.Root
          key={popover.key}
          open
          onOpenChange={(open) => !open && closeOverlay(popover.key)}
        >
          <Popover.Portal>
            <Popover.Positioner
              anchor={popover.place}
              side="bottom"
              align="start"
              sideOffset={4}
              className="z-50"
            >
              <Popover.Popup
                data-overlay
                className="max-h-(--available-height) overflow-hidden rounded-lg bg-raised shadow-popup outline-none"
              >
                <ErrorBoundary onClose={() => closeOverlay(popover.key)}>
                  {popover.render(() => closeOverlay(popover.key))}
                </ErrorBoundary>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      )}
      {confirm && (
        <Dialog
          open
          onOpenChange={(open) => !open && confirm.resolve(false)}
          title={confirm.title}
          description={confirm.description}
          footer={
            <>
              {!confirm.isMessage && <Button onClick={() => confirm.resolve(false)}>Cancel</Button>}
              <Button
                variant={confirm.danger ? 'danger' : 'primary'}
                autoFocus
                onClick={() => confirm.resolve(true)}
              >
                {confirm.confirmLabel}
              </Button>
            </>
          }
        />
      )}
      {progress && <ProgressDialog {...progress} />}
    </>
  );
}
