"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

function subscribeToAuth(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", callback);
  window.addEventListener("token-updated", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("token-updated", callback);
  };
}

function getAuthSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(localStorage.getItem("token"));
}

function getServerAuthSnapshot(): boolean {
  return false;
}

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);

  const isLoggedIn = useSyncExternalStore(
    subscribeToAuth,
    getAuthSnapshot,
    getServerAuthSnapshot
  );

  const handleLogout = () => {
    localStorage.removeItem("token");
    document.cookie = "token=; path=/; max-age=0";
    window.dispatchEvent(new Event("token-updated"));
    setMenuOpen(false);
    router.push("/auth/login");
    router.refresh();
  };

  const navLinks = [
    { href: "/", label: "Home" },
    { href: "/Request", label: "Request" },
    { href: "/notification", label: "Notification" },
    { href: "/profile", label: "Profile" },
  ];

  return (
    <nav className="bg-blue-600 text-white py-4 px-6 md:px-16 shadow-sm sticky left-0 right-0 top-0">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        {/* Top Row on Mobile + Brand on Desktop */}
        <div className="flex items-center justify-between">
          <Link
            href="/"
            onClick={() => setMenuOpen(false)}
            className="flex items-center gap-2 text-xl font-bold tracking-wide hover:opacity-90 transition shrink-0"
          >
            <i className="fa-solid fa-user-group" />
            <span>Social Media</span>
          </Link>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            className="md:hidden px-3 py-1.5 rounded-lg hover:bg-blue-500 transition cursor-pointer text-sm font-medium"
          >
            {menuOpen ? (
              <i className="fa-solid fa-xmark text-xl" />
            ) : (
              <i className="fa-solid fa-bars text-xl" />
            )}
          </button>
        </div>

        {/* Links + Auth Actions */}
        <div
          className={`${
            menuOpen ? "flex" : "hidden"
          } md:flex flex-col md:flex-row md:items-center md:justify-between md:flex-1 gap-4 md:ml-8`}
        >
          <ul className="flex flex-col md:flex-row flex-wrap items-center gap-3 md:gap-6 text-base font-medium">
            {navLinks.map((item) => {
              const isActive = pathname === item.href;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className={`px-2.5 py-1 rounded transition whitespace-nowrap ${
                      isActive
                        ? "bg-white text-blue-600 font-semibold"
                        : "hover:bg-blue-500"
                    }`}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>

          {/* Auth Actions */}
          <div className="flex items-center justify-center md:justify-end gap-3 text-sm font-medium w-full md:w-auto shrink-0">
            {isLoggedIn ? (
              <button
                type="button"
                onClick={handleLogout}
                className="bg-white text-blue-600 hover:bg-blue-50 px-4 py-2 rounded-lg transition cursor-pointer"
              >
                LogOut
              </button>
            ) : (
              <>
                <Link
                  href="/auth/login"
                  onClick={() => setMenuOpen(false)}
                  className="px-3 py-2 rounded-lg hover:bg-blue-500 transition"
                >
                  Login
                </Link>
                <Link
                  href="/auth/register"
                  onClick={() => setMenuOpen(false)}
                  className="bg-white text-blue-600 hover:bg-blue-50 px-4 py-2 rounded-lg transition"
                >
                  Register
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
}