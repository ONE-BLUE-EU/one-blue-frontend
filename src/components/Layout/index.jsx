import React, { useRef, useState } from "react";
import Helmet from "react-helmet";
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Dropdown } from "antd";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, ChevronDown, Database, Earth, FlaskConical, Layers, Library, LogIn, Microscope, TestTubes } from "lucide-react";
import { Header, NavBar, Footer } from "@civicactions/data-catalog-components";
import config from "../../assets/config.json";
import links from "../../assets/menu.json";
import logo from "../../theme/images/logo.png";
import oneBlueBlue from "../../theme/images/one-blue-blue.png";
import euNotice from "../../theme/images/eu-notice.png";
import "./navigation.scss";

const descriptions = {
  "Sample catalogue": "Explore samples across campaigns",
  "Result catalogue": "Search measurements and findings",
  "Access datasets": "Browse all published datasets",
  "Data dictionaries": "Explore field definitions",
};
const icons = {
  "Sample catalogue": TestTubes,
  "Result catalogue": Microscope,
  "Access datasets": Database,
  "Data dictionaries": BookOpen,
};

async function fetchThemes(apiURL, signal) {
  const response = await fetch(`${apiURL}/metastore/schemas/theme/items`, { signal });
  if (!response.ok) throw new Error(`Theme request failed (${response.status}).`);
  const themes = await response.json();
  if (!Array.isArray(themes) || themes.some(theme => typeof theme?.data !== "string" || !theme.data.trim())) {
    throw new Error("The themes response is invalid.");
  }
  return [...new Set(themes.map(theme => theme.data.trim()))].sort((a, b) =>
    Number(!/^sampling campaign$/i.test(a)) - Number(!/^sampling campaign$/i.test(b)) || a.localeCompare(b)
  );
}

function menuLink(label, url, Icon, description) {
  return <NavLink to={url} className="data-menu-link">
    <span className="data-menu-icon"><Icon size={19} aria-hidden="true" /></span>
    <span className="data-menu-text"><span>{label}</span>{description && <span className="data-menu-description" aria-hidden="true">{description}</span>}</span>
  </NavLink>;
}

function DataMenu({ item, location, open, setOpen, keyboard, setKeyboard, buttonRef }) {
  const navigate = useNavigate();
  const apiURL = import.meta.env.VITE_REACT_APP_ROOT_URL;
  const themes = useQuery({
    queryKey: ["navigation-themes", apiURL],
    queryFn: ({ signal }) => fetchThemes(apiURL, signal),
    enabled: open,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const linkItem = child => ({
    key: child.url,
    label: menuLink(child.label, child.url, icons[child.label], descriptions[child.label]),
  });
  const children = Object.fromEntries(item.children.map(child => [child.label, child]));
  const themeItems = themes.isError
    ? [{ key: "retry-themes", className: "data-menu-theme", label: <span className="data-menu-status">Themes unavailable: {themes.error.message} Retry</span> }]
    : themes.isPending
      ? [{ key: "loading-themes", className: "data-menu-theme", disabled: true, label: <span className="data-menu-status">Loading themes…</span> }]
      : themes.data.length
        ? themes.data.map(theme => {
          const Icon = /^sampling campaign$/i.test(theme) ? FlaskConical : /external/i.test(theme) ? Earth : /literature/i.test(theme) ? Library : Layers;
          return {
            key: `theme:${theme}`,
            className: "data-menu-theme",
            label: menuLink(theme, `/search?theme=${encodeURIComponent(theme)}`, Icon),
          };
        })
        : [{ key: "no-themes", className: "data-menu-theme", disabled: true, label: <span className="data-menu-status">No themes published</span> }];
  const items = [
    { type: "group", label: "Catalogues", children: [linkItem(children["Sample catalogue"]), linkItem(children["Result catalogue"])] },
    { type: "group", label: "Datasets", children: [linkItem(children["Access datasets"]), ...themeItems] },
    { type: "group", label: "Reference", children: [linkItem(children["Data dictionaries"])] },
  ];
  return (
    <Dropdown
      trigger={["hover", "click"]}
      autoFocus={keyboard}
      open={open}
      onOpenChange={(next, info) => { if (info.source !== "menu") setOpen(next); }}
      overlayClassName="data-navigation-dropdown"
      menu={{ items, onClick: ({ key, domEvent }) => {
        if (key === "retry-themes") {
          domEvent.preventDefault();
          themes.refetch();
        } else {
          setOpen(false);
          if (domEvent.type === "keydown") navigate(key.startsWith("theme:") ? `/search?theme=${encodeURIComponent(key.slice(6))}` : key);
        }
      } }}
    >
      <button ref={buttonRef} type="button" aria-expanded={open} aria-haspopup="menu" onPointerEnter={() => setKeyboard(false)} onKeyDown={event => {
        if (["ArrowDown", "Enter", " "].includes(event.key)) setKeyboard(true);
        if (event.key === "ArrowDown") { event.preventDefault(); setOpen(true); }
      }} className={`data-navigation-button${item.children.some(child => location.pathname === child.url || location.pathname.startsWith(`${child.url}/`)) ? " active" : ""}`}>
        {item.label}<ChevronDown size={16} aria-hidden="true" />
      </button>
    </Dropdown>
  );
}

const Layout = ({
  children,
  title,
  description,
  home = false
}) => {
  const location = useLocation();
  const [dataMenuOpen, setDataMenuOpen] = useState(false);
  const [dataMenuKeyboard, setDataMenuKeyboard] = useState(false);
  const dataButtonRef = useRef(null);
  const openDataMenu = () => {
    const button = dataButtonRef.current;
    const navigation = button.closest(".dc-main-navigation");
    const toggle = navigation.querySelector(".navbar-toggler");
    const collapse = navigation.querySelector(".navbar-collapse");
    if (toggle && window.getComputedStyle(toggle).display !== "none" && collapse && !collapse.classList.contains("show") && !collapse.classList.contains("collapsing")) {
      toggle.click();
    }
    requestAnimationFrame(() => {
      button.scrollIntoView({ block: "start" });
      button.focus({ preventScroll: true });
      setDataMenuKeyboard(true);
      setDataMenuOpen(true);
    });
  };
  return (
    <div className={`App${home ? " home-layout" : ""}`}>
      <Helmet
        title={`${title} - One Blue`}
        description={description}
        generator="ONE-BLUE (https://one-blue.eu)"
        defer={false}
        htmlAttributes={{
          "lang": "en"
        }}
      />
      <div class="site-header">
      <div class="container">
      <div class="dc-header" style={{maxWidth: "220px"}}>
        <div class="container">
          <div class="branding"><a class="dc-logo" href="/"><img src={logo} alt="One Blue logo"/></a>
          <div class="dc-site-name"><a href="/">{config.site}</a>
          <div class="dc-slogan">{config.slogan}</div>
          </div>
          </div>
          
          </div>
      </div>
      
      <NavBar
        navItems={links.main.map(item => item.children ? (
          <DataMenu key={item.label} item={item} location={location} open={dataMenuOpen} setOpen={setDataMenuOpen} keyboard={dataMenuKeyboard} setKeyboard={setDataMenuKeyboard} buttonRef={dataButtonRef} />
        ) : item.external ? (
          <a key={item.url} href={item.url} target="_blank" rel="noopener noreferrer" className="atlas-navigation-link">{item.label}</a>
        ) : <NavLink key={item.url} to={item.url}>{item.label}</NavLink>)}
        customClasses={config.container}
      />
      </div>
      </div>
      <main>
        {typeof children === "function" ? children({ openDataMenu }) : children}
      </main>
      <div class="dc-footer">
        <div class="container page-footer">
          <div class="branding">
            <p><img src={oneBlueBlue}/><br/></p>
          
          <img src={euNotice}/></div><br/>
          
          <div class="dc-menu navigation-menu " aria-label="leftnav" id="leftnav">
          <div class="social">
          <a href="https://one-blue.eu"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="feather feather-link"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg></a>
          <a href="https://www.linkedin.com/company/102094360/admin/feed/posts/?feedType=following"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="feather feather-linkedin"><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"></path><rect x="2" y="9" width="4" height="12"></rect><circle cx="4" cy="4" r="2"></circle></svg></a>   
          <a href="https://twitter.com/one_blue_eu"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="feather feather-twitter"><path d="M23 3a10.9 10.9 0 0 1-3.14 1.53 4.48 4.48 0 0 0-7.86 3v1A10.66 10.66 0 0 1 3 4s-4 9 5 13a11.64 11.64 0 0 1-7 2c9 5 20 0 20-11.5a4.5 4.5 0 0 0-.08-.83A7.72 7.72 0 0 0 23 3z"></path></svg></a>
          <a href="https://www.instagram.com/oneblue.eu/"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="feather feather-instagram"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line></svg></a>
          </div>
          <div className="footer-user-area"><a href="/user"><LogIn size={16} aria-hidden="true" /> User area</a></div>
          </div>
          <div class="dc-menu navigation-menu " aria-label="rightnav" id="rightnav"><ul></ul></div></div></div>
    </div>
  );
};

export default Layout;
