import { Menu } from '@base-ui/react/menu';
import { Popover } from '@base-ui/react/popover';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { anchorToVirtual } from './menu-types';
import { MENU_POPUP, MenuEntries } from './MenuEntries';
import { closeOverlays, useOverlays } from './overlays';

/** Renders the shared menu, popover and confirmation. Mounted once, next to the app. */
export function OverlayHost() {
  const { menu, popover, confirm } = useOverlays();
  return (
    <>
      {menu && (
        <Menu.Root
          key={menu.key}
          open
          modal={false}
          onOpenChange={(open) => !open && closeOverlays()}
        >
          <Menu.Portal>
            <Menu.Positioner
              anchor={anchorToVirtual(menu.anchor)}
              side="bottom"
              align="start"
              sideOffset={menu.anchor instanceof Element ? 4 : 0}
              className="z-50"
            >
              <Menu.Popup data-overlay className={MENU_POPUP}>
                <MenuEntries entries={menu.entries} />
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      )}
      {popover && (
        <Popover.Root key={popover.key} open onOpenChange={(open) => !open && closeOverlays()}>
          <Popover.Portal>
            <Popover.Positioner
              anchor={anchorToVirtual(popover.anchor)}
              side={popover.side ?? 'bottom'}
              align="start"
              sideOffset={4}
              className="z-50"
            >
              <Popover.Popup
                data-overlay
                className="max-h-(--available-height) overflow-hidden rounded-lg bg-raised shadow-popup outline-none"
              >
                {popover.render(closeOverlays)}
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
              <Button onClick={() => confirm.resolve(false)}>Cancel</Button>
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
    </>
  );
}
