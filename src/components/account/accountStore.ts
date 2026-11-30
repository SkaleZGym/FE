"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { Locale } from "@/i18n/config";
import { api, type BeProduct, type Cart, type Me } from "@/lib/client";

/**
 * 로그인 상태 · 장바구니 개수 · 위시리스트(상품 코드)를 페이지 전체가 함께 쓰는 작은 저장소.
 * 헤더·상품 패널·마이페이지가 같은 값을 보고, 바뀌면 함께 다시 그린다.
 */
type State = {
  status: "loading" | "guest" | "member";
  me: Me | null;
  cartCount: number;
  /** 찜한 상품의 BE 상품 코드 → BE 상품 번호 */
  wishes: Map<string, number>;
};

/**
 * 장바구니에 담겨 개수가 늘었을 때 window 로 보내는 신호. 헤더의 장바구니 숫자와 퀵메뉴 동그라미가 '팍' 무는 반응을 한다
 * (담겼다는 것을 바로 알게). 처음 불러올 때와 줄어들 때는 보내지 않는다
 */
export const CART_ADDED_EVENT = "skz:cart-added";
/** 찜한 상품이 늘었을 때 보내는 신호 (퀵메뉴 동그라미가 한 번 문다). 처음 불러올 때와 뺄 때는 보내지 않는다 */
export const WISH_ADDED_EVENT = "skz:wish-added";
let wishesKnown = false;
let cartKnown = false; // 장바구니 개수를 한 번이라도 불러왔는가 (처음 불러올 때는 '늘었다'고 보지 않는다)

const initial: State = { status: "loading", me: null, cartCount: 0, wishes: new Map() };
let state = initial;
let started = false;
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

export async function refreshAccount(locale: Locale) {
  try {
    const me = await api<Me>("/members/me", { locale });
    set({ status: "member", me });
    await Promise.all([refreshCart(locale), refreshWishes(locale)]);
  } catch {
    set({ status: "guest", me: null, cartCount: 0, wishes: new Map() });
  }
}

export async function refreshCart(locale: Locale) {
  try {
    const cart = await api<Cart>("/cart", { locale });
    const count = cart.items.reduce((sum, item) => sum + item.quantity, 0);
    const grew = cartKnown && count > state.cartCount;
    cartKnown = true;
    set({ cartCount: count });
    if (grew) window.dispatchEvent(new Event(CART_ADDED_EVENT));
  } catch {
    // 장바구니 개수는 못 불러와도 화면을 막지 않는다
  }
}

export async function refreshWishes(locale: Locale) {
  try {
    const wishes = await api<BeProduct[]>("/wishes", { locale });
    const grew = wishesKnown && wishes.length > state.wishes.size;
    wishesKnown = true;
    set({ wishes: new Map(wishes.map((product) => [product.sku, product.id])) });
    if (grew) window.dispatchEvent(new Event(WISH_ADDED_EVENT));
  } catch {
    // 위시리스트도 마찬가지
  }
}

export function setMe(me: Me) {
  set({ me });
}

export async function logout() {
  await fetch("/api/auth/logout", { method: "POST" });
  cartKnown = false;
  wishesKnown = false;
  set({ status: "guest", me: null, cartCount: 0, wishes: new Map() });
}

/** 로그아웃하고 메인으로 (로그인 상태 저장소까지 처음부터 다시 불러오도록 전체 새로고침). 마이페이지·퀵메뉴·휴대폰 메뉴가 같이 쓴다 */
export async function signOut(locale: Locale) {
  await logout();
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(`/${locale}`);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** 처음 쓰는 컴포넌트가 로그인 상태를 한 번 불러온다 */
export function useAccount(locale: Locale) {
  const snapshot = useSyncExternalStore(subscribe, () => state, () => initial);
  useEffect(() => {
    if (started) return;
    started = true;
    void refreshAccount(locale);
  }, [locale]);
  return snapshot;
}
