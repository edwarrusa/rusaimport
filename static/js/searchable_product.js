/**
 * RusaImport Lightweight Searchable Product Picker
 * Vanilla JS combobox supporting multi-word live SKU/Name/Category search,
 * keyboard navigation, optional in-stock filtering, and dynamic stock badges.
 */
(function (window) {
    function escapeHtml(str) {
        return String(str || "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    function matchesQuery(prod, rawQuery) {
        const q = (rawQuery || "").trim().toLowerCase();
        if (!q) return true;
        const haystack = `${prod.sku || ""} ${prod.name || ""} ${prod.category || ""}`.toLowerCase();
        // Multi-word AND match: "solar 500" matches "RI-SOL-500 Solar Panel 500W"
        const tokens = q.split(/\s+/).filter(Boolean);
        return tokens.every(tok => haystack.includes(tok));
    }

    function createProductPicker(config) {
        const container = config.container;
        const products = config.products || [];
        const getStock = config.getStock || (() => null);
        const inputName = config.inputName || "product_id";
        const placeholder = config.placeholder || "Type SKU, product name, or category...";
        const showPrice = config.showPrice !== false;
        const showCost = Boolean(config.showCost);
        const showStock = config.showStock !== false;
        const onlyInStockDefault = Boolean(config.onlyInStock);
        const required = config.required !== false;
        const onSelect = config.onSelect || function () {};
        const compact = Boolean(config.compact);

        let selectedProduct = null;
        let highlightedIndex = -1;
        let currentFiltered = [];
        let isOpen = false;
        let onlyInStock = onlyInStockDefault;

        container.classList.add("relative", "product-picker-root");

        const padClass = compact ? "px-2.5 py-2 text-xs" : "px-3 py-2.5 text-sm";
        container.innerHTML = `
            <input type="hidden" name="${escapeHtml(inputName)}" class="pp-hidden-id" value="">
            <div class="relative flex items-center">
                <svg class="w-4 h-4 text-slate-400 absolute left-2.5 pointer-events-none" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 104.5 4.5a7.5 7.5 0 0012.15 12.15z"/>
                </svg>
                <input type="text"
                       autocomplete="off"
                       ${required ? "required" : ""}
                       placeholder="${escapeHtml(placeholder)}"
                       class="pp-search-input w-full rounded-lg border border-slate-300 bg-white pl-9 pr-20 sm:pr-24 ${padClass} font-medium text-slate-900 focus:border-indigo-600 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none">
                <div class="absolute right-1.5 flex items-center gap-1">
                    <span class="pp-stock-pill hidden px-1.5 sm:px-2 py-0.5 rounded text-[10px] sm:text-[11px] font-bold whitespace-nowrap"></span>
                    <button type="button" tabindex="-1" title="Clear selection"
                            class="pp-clear-btn hidden text-slate-400 hover:text-rose-600 px-1 text-base leading-none font-bold">&times;</button>
                </div>
            </div>
            <div class="pp-dropdown hidden absolute z-50 left-0 right-0 w-full mt-1 max-h-64 sm:max-h-72 overflow-y-auto rounded-xl border border-slate-300 bg-white shadow-2xl divide-y divide-slate-100"></div>
        `;

        const hiddenInput = container.querySelector(".pp-hidden-id");
        const searchInput = container.querySelector(".pp-search-input");
        const stockPill = container.querySelector(".pp-stock-pill");
        const clearBtn = container.querySelector(".pp-clear-btn");
        const dropdown = container.querySelector(".pp-dropdown");

        function formatStockBadge(qty) {
            if (qty === null || qty === undefined) return "";
            if (qty > 5) {
                return `<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold whitespace-nowrap">Stock: ${qty}</span>`;
            } else if (qty > 0) {
                return `<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold whitespace-nowrap">Stock: ${qty}</span>`;
            }
            return `<span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[11px] font-bold whitespace-nowrap">Stock: 0</span>`;
        }

        function updateSelectedStockPill() {
            if (!selectedProduct || !showStock) {
                stockPill.classList.add("hidden");
                return;
            }
            const qty = getStock(selectedProduct.id);
            if (qty === null || qty === undefined) {
                stockPill.classList.add("hidden");
                return;
            }
            stockPill.textContent = `Stock: ${qty}`;
            stockPill.className = "pp-stock-pill px-2 py-0.5 rounded text-[11px] font-bold whitespace-nowrap " + (
                qty > 5
                    ? "bg-emerald-100 text-emerald-800"
                    : qty > 0
                        ? "bg-amber-100 text-amber-800"
                        : "bg-rose-100 text-rose-700"
            );
        }

        function renderOptions(query) {
            currentFiltered = products.filter(p => {
                if (!matchesQuery(p, query)) return false;
                if (onlyInStock && showStock) {
                    const qty = getStock(p.id) || 0;
                    if (qty <= 0) return false;
                }
                return true;
            });

            // Sort matching items so products with stock at the selected location appear first
            if (showStock) {
                currentFiltered.sort((a, b) => {
                    const sa = getStock(a.id) || 0;
                    const sb = getStock(b.id) || 0;
                    if ((sb > 0) !== (sa > 0)) return sb > 0 ? 1 : -1;
                    return (a.name || "").localeCompare(b.name || "");
                });
            }

            if (currentFiltered.length === 0) {
                const msg = onlyInStock
                    ? `No in-stock products found at this location${query ? ` for "${escapeHtml(query)}"` : ""}.`
                    : `No matching products found${query ? ` for "${escapeHtml(query)}"` : ""}.`;
                dropdown.innerHTML = `
                    <div class="px-4 py-4 text-center text-xs text-slate-500 space-y-2">
                        <div>${msg}</div>
                        ${onlyInStock ? `<button type="button" class="pp-show-all-btn text-indigo-600 font-semibold hover:underline">Show all catalog products (including 0 stock)</button>` : ""}
                    </div>
                `;
                const showAllBtn = dropdown.querySelector(".pp-show-all-btn");
                if (showAllBtn) {
                    showAllBtn.addEventListener("mousedown", function (e) {
                        e.preventDefault();
                        onlyInStock = false;
                        renderOptions(query);
                    });
                }
                highlightedIndex = -1;
                return;
            }

            highlightedIndex = 0;
            dropdown.innerHTML = currentFiltered
                .slice(0, 80)
                .map((p, idx) => {
                    const qty = showStock ? getStock(p.id) : null;
                    const metaRight = [];
                    if (showStock && qty !== null) metaRight.push(formatStockBadge(qty));
                    if (showPrice && p.price !== undefined) {
                        metaRight.push(`<span class="text-xs font-bold text-slate-800 whitespace-nowrap">$${Number(p.price).toFixed(2)}</span>`);
                    }
                    if (showCost && p.cost !== undefined) {
                        metaRight.push(`<span class="text-[11px] font-semibold text-slate-500 whitespace-nowrap">Cost: $${Number(p.cost).toFixed(2)}</span>`);
                    }
                    const isSelected = selectedProduct && selectedProduct.id === p.id;
                    return `
                        <button type="button" data-idx="${idx}"
                                class="pp-option w-full text-left px-3.5 py-2.5 hover:bg-indigo-50 transition ${idx === 0 ? "bg-indigo-50/70" : ""} ${isSelected ? "bg-indigo-50" : ""}">
                            <div class="flex items-center justify-between gap-2">
                                <div class="flex items-center gap-1.5 min-w-0">
                                    <span class="font-mono text-[11px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded">${escapeHtml(p.sku)}</span>
                                    ${p.category ? `<span class="text-[10px] text-slate-400 truncate">${escapeHtml(p.category)}</span>` : ""}
                                </div>
                                <div class="flex items-center gap-1.5 flex-shrink-0">
                                    ${metaRight.join("")}
                                </div>
                            </div>
                            <div class="text-xs font-semibold text-slate-900 mt-1 leading-snug break-words">
                                ${escapeHtml(p.name)}
                            </div>
                        </button>
                    `;
                })
                .join("");

            dropdown.querySelectorAll(".pp-option").forEach(btn => {
                btn.addEventListener("mousedown", function (e) {
                    e.preventDefault();
                    const idx = parseInt(this.getAttribute("data-idx"), 10);
                    if (currentFiltered[idx]) {
                        selectProduct(currentFiltered[idx]);
                    }
                });
            });
        }

        function openDropdown() {
            isOpen = true;
            const query =
                selectedProduct && searchInput.value === `${selectedProduct.sku} — ${selectedProduct.name}`
                    ? ""
                    : searchInput.value;
            renderOptions(query);
            dropdown.classList.remove("hidden");
        }

        function closeDropdown() {
            isOpen = false;
            dropdown.classList.add("hidden");
        }

        function selectProduct(prod, silent) {
            selectedProduct = prod;
            hiddenInput.value = prod ? String(prod.id) : "";
            searchInput.value = prod ? `${prod.sku} — ${prod.name}` : "";
            searchInput.setCustomValidity("");
            if (prod) {
                clearBtn.classList.remove("hidden");
            } else {
                clearBtn.classList.add("hidden");
            }
            updateSelectedStockPill();
            closeDropdown();
            if (!silent) {
                onSelect(prod);
            }
        }

        function clearSelection() {
            selectedProduct = null;
            hiddenInput.value = "";
            searchInput.value = "";
            clearBtn.classList.add("hidden");
            stockPill.classList.add("hidden");
            onSelect(null);
            searchInput.focus();
            openDropdown();
        }

        function updateHighlight(newIdx) {
            const items = dropdown.querySelectorAll(".pp-option");
            if (!items.length) return;
            if (newIdx < 0) newIdx = items.length - 1;
            if (newIdx >= items.length) newIdx = 0;
            items.forEach((el, i) => {
                el.classList.toggle("bg-indigo-50", i === newIdx);
            });
            highlightedIndex = newIdx;
            items[newIdx].scrollIntoView({ block: "nearest" });
        }

        searchInput.addEventListener("focus", function () {
            openDropdown();
            if (selectedProduct) {
                this.select();
            }
        });

        searchInput.addEventListener("input", function () {
            if (selectedProduct && this.value !== `${selectedProduct.sku} — ${selectedProduct.name}`) {
                selectedProduct = null;
                hiddenInput.value = "";
                stockPill.classList.add("hidden");
                clearBtn.classList.toggle("hidden", !this.value);
            }
            if (!isOpen) {
                dropdown.classList.remove("hidden");
                isOpen = true;
            }
            renderOptions(this.value);
        });

        searchInput.addEventListener("keydown", function (e) {
            if (!isOpen && (e.key === "ArrowDown" || e.key === "Enter")) {
                openDropdown();
                return;
            }
            if (e.key === "ArrowDown") {
                e.preventDefault();
                updateHighlight(highlightedIndex + 1);
            } else if (e.key === "ArrowUp") {
                e.preventDefault();
                updateHighlight(highlightedIndex - 1);
            } else if (e.key === "Enter") {
                if (isOpen && currentFiltered.length > 0) {
                    e.preventDefault();
                    const pick = currentFiltered[highlightedIndex >= 0 ? highlightedIndex : 0];
                    if (pick) selectProduct(pick);
                }
            } else if (e.key === "Escape") {
                closeDropdown();
            }
        });

        searchInput.addEventListener("blur", function () {
            setTimeout(() => {
                closeDropdown();
                if (!hiddenInput.value && searchInput.value.trim()) {
                    const typed = searchInput.value.trim().toLowerCase();
                    const exact = products.find(
                        p => p.sku.toLowerCase() === typed || `${p.sku} — ${p.name}`.toLowerCase() === typed
                    );
                    if (exact) {
                        selectProduct(exact);
                    }
                }
            }, 150);
        });

        clearBtn.addEventListener("click", clearSelection);

        const parentForm = container.closest("form");
        if (parentForm && required) {
            parentForm.addEventListener("submit", function (e) {
                if (!hiddenInput.value) {
                    e.preventDefault();
                    searchInput.setCustomValidity("Please select a product from the list.");
                    searchInput.reportValidity();
                    searchInput.focus();
                    openDropdown();
                } else {
                    searchInput.setCustomValidity("");
                }
            });
        }

        const api = {
            refresh: function () {
                updateSelectedStockPill();
                if (isOpen) {
                    renderOptions(searchInput.value);
                }
            },
            setOnlyInStock: function (flag) {
                onlyInStock = Boolean(flag);
                if (isOpen) {
                    renderOptions(searchInput.value);
                }
            },
            getSelected: function () {
                return selectedProduct;
            },
            setSelectedById: function (id, silent) {
                const found = products.find(p => String(p.id) === String(id));
                if (found) selectProduct(found, silent);
            },
            clear: clearSelection,
        };

        container._productPicker = api;
        return api;
    }

    window.RusaProductPicker = {
        create: createProductPicker,
        matchesQuery: matchesQuery,
    };
})(window);
