import type OpenFin from "@openfin/core";
import { Dock, Home, Storefront, type App } from "@openfin/workspace";
import {
	BrowserSnapshotWindow,
	BrowserWindowModule,
	CustomActionCallerType,
	getCurrentSync,
	GlobalContextMenuItemTemplate,
	GlobalContextMenuOptionType,
	OpenGlobalContextMenuPayload,
	init,
	PageLayout,
	type BrowserCreateWindowRequest,
	type CustomActionPayload,
	type Page,
	type PageLayoutDetails,
	type WorkspacePlatformProvider
} from "@openfin/workspace-platform";
import * as Notifications from "@openfin/workspace/notifications";
import { register as registerDock } from "./dock";
import { register as registerHome } from "./home";
import { launchApp } from "./launch";
import { register as registerNotifications } from "./notifications";
import type { CustomSettings, PlatformSettings } from "./shapes";
import { register as registerStore } from "./store";

let closeStartTime = new Date().getTime();
const closeStartTimes = new Map();

window.addEventListener("DOMContentLoaded", async () => {
	// Load the settings from the manifest
	const settings = await getManifestCustomSettings();

	// When the platform api is ready we bootstrap the platform.
	const platform = fin.Platform.getCurrentSync();
	await platform.once("platform-api-ready", async () =>
		initializeWorkspaceComponents(settings.platformSettings, settings.customSettings)
	);

	// The DOM is ready so initialize the platform
	// Provide default icons and default theme for the browser windows
	await initializeWorkspacePlatform(settings.platformSettings, settings.customSettings ?? {});

	//platform.addListener("view-created", (ev) => {
	//	console.log("event view-created: ", JSON.stringify(ev))
	//});

	platform.addListener("window-closed", (ev) => {
		let closeTime = new Date().getTime();
		console.log(ev.name, "time taken: ", (closeTime - closeStartTimes.get(ev.name))/1000 , ", closed = ", (closeTime - closeStartTime) / 1000)
		//console.log("event window-closed: ", JSON.stringify(ev))
	})
});

/**
 * Initialize the workspace platform.
 * @param platformSettings The platform settings from the manifest.
 * @param browserSettings The custom settings from the manifest.
 * @param browserSettings.newPageUrl A new page url to load when the browser is opened.
 * @param browserSettings.newTabUrl A new view url to load when the browser is opened.
 */
async function initializeWorkspacePlatform(
	platformSettings: PlatformSettings,
	browserSettings: { newPageUrl?: string; newTabUrl?: string }
): Promise<void> {
	console.log("Initializing workspace platform");
	let newPageUrl: string | undefined;
	let newTabUrl: string | undefined;

	if (browserSettings?.newPageUrl !== undefined && browserSettings?.newPageUrl !== "") {
		newPageUrl = browserSettings.newPageUrl;
	}
	if (browserSettings?.newTabUrl !== undefined && browserSettings?.newTabUrl !== "") {
		newTabUrl = browserSettings.newTabUrl;
	}

	await init({
		browser: {
			defaultWindowOptions: {
				icon: platformSettings.icon,
				workspacePlatform: {
					pages: [],
					favicon: platformSettings.icon,
					newPageUrl,
					newTabUrl
				}
			}
		},
		theme: [
			{
				label: "Default",
				default: "dark",
				palette: {
					brandPrimary: "#0A76D3",
					brandSecondary: "#383A40",
					backgroundPrimary: "#1E1F23"
				}
			}
		],
		customActions: {
			"launch-app": async (e): Promise<void> => {
				if (
					e.callerType === CustomActionCallerType.CustomButton ||
					e.callerType === CustomActionCallerType.CustomDropdownItem
				) {
					await launchApp(e.customData as App);
				}
			},
			"close-test-windows": async (payload: CustomActionPayload): Promise<void> => {
				
				closeStartTime = new Date().getTime();

				const platform = getCurrentSync();
				platform.Browser.getAllWindows()
					.then((browserWindows) => {
						browserWindows.forEach((browserWindow) => {
							if (browserWindow.openfinWindow.identity.name.indexOf("window") == 0) {
								closeStartTimes.set(browserWindow.openfinWindow.identity.name, new Date().getTime() );
								browserWindow.openfinWindow.close()
							}
						})
					})
			},
			"performance-browser-test": async (payload: CustomActionPayload): Promise<void> => {

				const testStartTime = new Date().getTime();
				const launchTimes = new Map();

				if (payload.callerType == CustomActionCallerType.GlobalContextMenu) {
					for (let i = 0; i < payload.customData.numberWindows; ++i) {

						const pagelayout: PageLayout = {
							content: [
								{
									type: "stack",
									content: [
										{
											type: "component",
											componentName: "view",
											componentState: {
												uuid: fin.me.identity.uuid,
												name: "view"+i,
												url: payload.customData.windowUrl
											} as Partial<OpenFin.ViewOptions>
										}
									]
								}

							]
						}

						const page: Page = {
							pageId: randomUUID(),
							title: "window " + i,
							layout: {
								...pagelayout,
								layoutDetails: { layoutId: `layout-${randomUUID()}` } as unknown as PageLayoutDetails
							}
						}

						const pages: Page[] = [page];

						const options: BrowserCreateWindowRequest = {
							name: "window" + i,
							defaultTop: 40 * i,
							defaultLeft: 40 * i,
							workspacePlatform: { pages }
						};

						const platform = getCurrentSync();

						launchTimes.set("window"+i, new Date().getTime() );

						platform.Browser.createWindow(options)
							.then((browser) => {
								let creationTime = new Date().getTime();
								console.log(browser.identity.name, "time taken: ", (creationTime - launchTimes.get(browser.identity.name))/1000 , ", created = ", (creationTime - testStartTime) / 1000)
							})

					}
				}
			},
			"performance-snapshot-test": async (payload: CustomActionPayload): Promise<void> => {

				if (payload.callerType == CustomActionCallerType.GlobalContextMenu) {
					const windowsOptions: BrowserSnapshotWindow[] = [];
					for (let i = 0; i < payload.customData.numberWindows; ++i) {
						const options = await getWindowOptions(i, payload.customData.windowUrl, payload.customData.hasPreload);
						windowsOptions.push(options);
					}

					const platform = fin.Platform.getCurrentSync();
					//const markOF = LogMark(['OpenFin', 'Platform', 'applySnapshot'], markOptions.join('.'));
					let d = new Date();
					console.log("10 window test start ", d.getTime())
					await platform.applySnapshot({ windows: windowsOptions })
						.catch(console.error)
					//.finally(() => {
					//	LogMeasure(markOF);
					//});

					async function getWindowOptions(index: number, url: string, hasPreload: boolean): Promise<BrowserSnapshotWindow> {

						let preloads: OpenFin.PreloadScript[] = [];
						if (hasPreload) {
							preloads = [
								{
									url: "http://localhost:8080/platform/preload.js"
								}
							]
						}

						const component: OpenFin.LayoutComponent = {
							type: 'component',
							componentName: 'view',
							componentState: {
								name: 'view' + index,
								url: url,
								api: {
									fin: "global",
									iframe: {
										sameOriginInjection: true
									}
								},
								//processAffinity: "process"+index,
								preloadScripts: preloads
							}
						};

						const layout: PageLayout = {
							settings: {
								hasHeaders: false,
							},
							content: [component]
						};
						const page = {
							title: `myPageTitle ${index}`,
							pageId: randomUUID(),
							layout
						};
						const options: BrowserSnapshotWindow = {
							name: "window" + index,
							defaultLeft: index * 60,
							defaultTop: index * 40,
							workspacePlatform: {
								pages: [page],
								title: `My Browser Title ${index}`,
								favicon: 'https://google.com/favicon.ico', // for testing purposes
							}
						};
						return options;
					}
				}
			}
		},
		overrideCallback
	});
}

/**
 * Bring the platform to life.
 * @param platformSettings The platform settings from the manifest.
 * @param customSettings The custom settings from the manifest.
 */
async function initializeWorkspaceComponents(
	platformSettings: PlatformSettings,
	customSettings?: CustomSettings
): Promise<void> {
	console.log("Initializing the bootstrapper");

	const apps: App[] = [];

	if (customSettings?.appsUrl) {
		try {
			const urlAppsResponse = await fetch(customSettings?.appsUrl);
			if (urlAppsResponse.ok) {
				const urlAppsJson = await urlAppsResponse.json();
				if (Array.isArray(urlAppsJson)) {
					apps.push(...urlAppsJson);
				}
			}
		} catch (err) {
			console.error(`Failed loading apps from ${customSettings?.appsUrl}`, err);
		}
	}

	if (customSettings?.apps && Array.isArray(customSettings.apps)) {
		apps.push(...customSettings.apps);
	}

	// Register with home and show it
	await registerHome(platformSettings, apps);
	await Home.show();

	// Register with store
	await registerStore(platformSettings, apps);

	// Register with dock
	await registerDock(platformSettings, apps);

	// Register with notifications
	await registerNotifications(platformSettings);

	// When the platform requests to be close we deregister from home and quit
	const providerWindow = fin.Window.getCurrentSync();
	await providerWindow.once("close-requested", async () => {
		await Home.deregister(platformSettings.id);
		await Storefront.deregister(platformSettings.id);
		await Dock.deregister();
		await Notifications.deregister(platformSettings.id);
		await fin.Platform.getCurrentSync().quit();
	});
}

/**
 * Read the custom settings from the manifest.fin.json.
 * @returns The custom settings from the manifest.
 */
async function getManifestCustomSettings(): Promise<{
	platformSettings: PlatformSettings;
	customSettings?: CustomSettings;
}> {
	// Get the manifest for the current application
	const app = await fin.Application.getCurrent();

	// Extract the custom settings for this application
	const manifest: OpenFin.Manifest & { customSettings?: CustomSettings } = await app.getManifest();
	return {
		platformSettings: {
			id: manifest.platform?.uuid ?? "",
			title: manifest.shortcut?.name ?? "",
			icon: manifest.platform?.icon ?? ""
		},
		customSettings: manifest.customSettings
	};
}

function overrideCallback(
	WorkspacePlatformProvider: OpenFin.Constructor<WorkspacePlatformProvider>
): WorkspacePlatformProvider {

	class Override extends WorkspacePlatformProvider {

		public async openGlobalContextMenu(
			req: OpenGlobalContextMenuPayload,
			callerIdentity: OpenFin.Identity
		): Promise<void> {
			const template = req.template;


			const testMenu: GlobalContextMenuItemTemplate = {
				label: "Tests",
				submenu: [
					{
						label: "applySnapshot",
						submenu: [
							{
								label: "Blank Windows",
								submenu: [
									{
										label: "1",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 1, windowUrl: "about:blank", hasPreload: false }
											}
										}
									},
									{
										label: "5",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 5, windowUrl: "about:blank", hasPreload: false }
											}
										}
									},
									{
										label: "10",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 10, windowUrl: "about:blank", hasPreload: false }
											}
										}
									},
									{
										label: "20",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 20, windowUrl: "about:blank", hasPreload: false }
											}
										}
									}
								]
							},
							{
								label: "Local Content Window tests",
								submenu: [
									{
										label: "1",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 1, windowUrl: "http://localhost:8080/platform/content.html", hasPreload: false }
											}
										}
									},
									{
										label: "5",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 5, windowUrl: "http://localhost:8080/platform/content.html", hasPreload: false }
											}
										}
									},
									{
										label: "10",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 10, windowUrl: "http://localhost:8080/platform/content.html", hasPreload: false }
											}
										}
									},
									{
										label: "20",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 20, windowUrl: "http://localhost:8080/platform/content.html", hasPreload: false }
											}
										}
									}
								]
							},
							{
								label: "example.com Windows",
								submenu: [
									{
										label: "1",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 1, windowUrl: "https://www.example.com", hasPreload: false }
											}
										}
									},
									{
										label: "5",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 5, windowUrl: "https://www.example.com", hasPreload: false }
											}
										}
									},
									{
										label: "10",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 10, windowUrl: "https://www.example.com", hasPreload: false }
											}
										}
									},
									{
										label: "20",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 20, windowUrl: "https://www.example.com", hasPreload: false }
											}
										}
									},
								]
							},
							{
								label: "Windows with 50 blank Iframes",
								submenu: [
									{
										label: "1",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 1, windowUrl: "http://localhost:8080/platform/50-blank-iframes.html", hasPreload: false }
											}
										}
									},
									{
										label: "5",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 5, windowUrl: "http://localhost:8080/platform/50-blank-iframes.html", hasPreload: false }
											}
										}
									},
									{
										label: "10",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 10, windowUrl: "http://localhost:8080/platform/50-blank-iframes.html", hasPreload: false }
											}
										}
									},
									{
										label: "20",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 20, windowUrl: "http://localhost:8080/platform/50-blank-iframes.html", hasPreload: false }
											}
										}
									},
								]
							},
							{
								label: "Windows with 50 local content Iframes",
								submenu: [
									{
										label: "1",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 1, windowUrl: "http://localhost:8080/platform/50-local-content-iframes.html", hasPreload: false }
											}
										}
									},
									{
										label: "5",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 5, windowUrl: "http://localhost:8080/platform/50-local-content-iframes.html", hasPreload: false }
											}
										}
									},
									{
										label: "10",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 10, windowUrl: "http://localhost:8080/platform/50-local-content-iframes.html", hasPreload: false }
											}
										}
									},
									{
										label: "20",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 20, windowUrl: "http://localhost:8080/platform/50-local-content-iframes.html", hasPreload: false }
											}
										}
									},
								]
							},
							{
								label: "Windows with 50 example.com Iframes",
								submenu: [
									{
										label: "1",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 1, windowUrl: "http://localhost:8080/platform/50-example-iframes.html", hasPreload: false }
											}
										}
									},
									{
										label: "5",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 5, windowUrl: "http://localhost:8080/platform/50-example-iframes.html", hasPreload: false }
											}
										}
									},
									{
										label: "10",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 10, windowUrl: "http://localhost:8080/platform/50-example-iframes.html", hasPreload: false }
											}
										}
									},
									{
										label: "20",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-snapshot-test",
												customData: { numberWindows: 20, windowUrl: "http://localhost:8080/platform/50-example-iframes.html", hasPreload: false }
											}
										}
									}
								]
							}
						]

					},
					{
						label: "createWindow",
						submenu: [
							{
								label: "Blank Windows",
								submenu: [
									{
										label: "1",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 1, windowUrl: "about:blank", hasPreload: false }
											}
										}
									},
									{
										label: "5",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 5, windowUrl: "about:blank", hasPreload: false }
											}
										}
									},
									{
										label: "10",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 10, windowUrl: "about:blank", hasPreload: false }
											}
										}
									},
									{
										label: "20",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 20, windowUrl: "about:blank", hasPreload: false }
											}
										}
									}
								]
							},
							{
								label: "Local Content Window tests",
								submenu: [
									{
										label: "1",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 1, windowUrl: "http://localhost:8080/platform/content.html", hasPreload: false }
											}
										}
									},
									{
										label: "5",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 5, windowUrl: "http://localhost:8080/platform/content.html", hasPreload: false }
											}
										}
									},
									{
										label: "10",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 10, windowUrl: "http://localhost:8080/platform/content.html", hasPreload: false }
											}
										}
									},
									{
										label: "20",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 20, windowUrl: "http://localhost:8080/platform/content.html", hasPreload: false }
											}
										}
									}
								]
							},
							{
								label: "example.com Windows",
								submenu: [
									{
										label: "1",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 1, windowUrl: "https://www.example.com", hasPreload: false }
											}
										}
									},
									{
										label: "5",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 5, windowUrl: "https://www.example.com", hasPreload: false }
											}
										}
									},
									{
										label: "10",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 10, windowUrl: "https://www.example.com", hasPreload: false }
											}
										}
									},
									{
										label: "20",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 20, windowUrl: "https://www.example.com", hasPreload: false }
											}
										}
									},
								]
							},
							{
								label: "Windows with 50 blank Iframes",
								submenu: [
									{
										label: "1",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 1, windowUrl: "http://localhost:8080/platform/50-blank-iframes.html", hasPreload: false }
											}
										}
									},
									{
										label: "5",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 5, windowUrl: "http://localhost:8080/platform/50-blank-iframes.html", hasPreload: false }
											}
										}
									},
									{
										label: "10",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 10, windowUrl: "http://localhost:8080/platform/50-blank-iframes.html", hasPreload: false }
											}
										}
									},
									{
										label: "20",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 20, windowUrl: "http://localhost:8080/platform/50-blank-iframes.html", hasPreload: false }
											}
										}
									},
								]
							},
							{
								label: "Windows with 50 local content Iframes",
								submenu: [
									{
										label: "1",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 1, windowUrl: "http://localhost:8080/platform/50-local-content-iframes.html", hasPreload: false }
											}
										}
									},
									{
										label: "5",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 5, windowUrl: "http://localhost:8080/platform/50-local-content-iframes.html", hasPreload: false }
											}
										}
									},
									{
										label: "10",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 10, windowUrl: "http://localhost:8080/platform/50-local-content-iframes.html", hasPreload: false }
											}
										}
									},
									{
										label: "20",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 20, windowUrl: "http://localhost:8080/platform/50-local-content-iframes.html", hasPreload: false }
											}
										}
									},
								]
							},
							{
								label: "Windows with 50 example.com Iframes",
								submenu: [
									{
										label: "1",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 1, windowUrl: "http://localhost:8080/platform/50-example-iframes.html", hasPreload: false }
											}
										}
									},
									{
										label: "5",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 5, windowUrl: "http://localhost:8080/platform/50-example-iframes.html", hasPreload: false }
											}
										}
									},
									{
										label: "10",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 10, windowUrl: "http://localhost:8080/platform/50-example-iframes.html", hasPreload: false }
											}
										}
									},
									{
										label: "20",
										type: "normal",
										data: {
											type: GlobalContextMenuOptionType.Custom,
											action: {
												id: "performance-browser-test",
												customData: { numberWindows: 20, windowUrl: "http://localhost:8080/platform/50-example-iframes.html", hasPreload: false }
											}
										}
									}
								]
							}
						]
					}
				]

			}
			template.unshift(testMenu);


			const testWindowClose: GlobalContextMenuItemTemplate = {
				label: "Close Test Windows",
				type: "normal",
				data: {
					type: GlobalContextMenuOptionType.Custom,
					action: {
						id: "close-test-windows"
					}
				}
			}
			template.unshift(testWindowClose);





			return super.openGlobalContextMenu({ ...req, template }, callerIdentity)

		}
	}

	return new Override();
}

function randomUUID(): string {
	if ("randomUUID" in window.crypto) {
		// eslint-disable-next-line no-restricted-syntax
		return window.crypto.randomUUID();
	}
	// Polyfill the window.crypto.randomUUID if we are running in a non secure context that doesn't have it
	// we are still using window.crypto.getRandomValues which is always available
	// https://stackoverflow.com/a/2117523/2800218
	/**
	 * Get random hex value.
	 * @param c The number to base the random value on.
	 * @returns The random value.
	 */
	function getRandomHex(c: string): string {
		// eslint-disable-next-line no-bitwise
		const rnd = window.crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4));
		return (
			// eslint-disable-next-line no-bitwise
			(Number(c) ^ rnd).toString(16)
		);
	}
	return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, getRandomHex);
}