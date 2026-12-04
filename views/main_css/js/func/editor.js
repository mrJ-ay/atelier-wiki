/* global editor, monaco, opennamu_monaco_custom, opennamu_xss_filter */

"use strict";

const opennamu_monaco_worker_base = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.56.0/esm/vs';
const opennamu_monaco_codicon_font = 'https://cdn.jsdelivr.net/npm/monaco-editor@0.56.0/esm/vs/base/browser/ui/codicons/codicon/codicon.ttf';

if(document.getElementById('opennamu_monaco_editor') !== null) {
    window.MonacoEnvironment = window.MonacoEnvironment || {};
    window.MonacoEnvironment.getWorker = function(module_id, label) {
        let worker_path = '/editor/editor.worker.js';

        if(label === 'json') {
            worker_path = '/language/json/json.worker.js';
        } else if(label === 'css' || label === 'scss' || label === 'less') {
            worker_path = '/language/css/css.worker.js';
        } else if(label === 'html' || label === 'handlebars' || label === 'razor') {
            worker_path = '/language/html/html.worker.js';
        } else if(label === 'typescript' || label === 'javascript') {
            worker_path = '/language/typescript/ts.worker.js';
        }

        const worker_name = label || 'editorWorkerService';
        const worker_url = opennamu_monaco_worker_base + worker_path;
        const worker_blob = URL.createObjectURL(new Blob([
            'import ' + JSON.stringify(worker_url) + ';'
        ], {
            type: 'text/javascript',
        }));
        const worker = new Worker(worker_blob, {
            type: 'module',
            name: worker_name,
        });

        setTimeout(function() {
            URL.revokeObjectURL(worker_blob);
        }, 60000);

        return worker;
    };

    window.opennamu_monaco_ready = import('https://cdn.jsdelivr.net/npm/monaco-editor@0.56.0/+esm').then(function(monaco) {
        document.querySelectorAll('style').forEach(function(style) {
            style.textContent = style.textContent.split('url(./codicon.ttf)').join('url(' + opennamu_monaco_codicon_font + ')');
        });
        window.monaco = monaco;
        return monaco;
    }).catch(function(error) {
        console.error('Monaco ESM load failed:', error);
        throw error;
    });
}

function do_insert_data(data) {
    const name = 'opennamu_edit_textarea';

    if(get_select_editor() === 'textarea' || window.editor === undefined || window.editor === null) {
        let textarea = document.getElementById(name);
        textarea.focus();

        let startPos = textarea.selectionStart;
        let endPos = textarea.selectionEnd;
        let myPos = textarea.value;

        textarea.value = myPos.substring(0, startPos) + data + myPos.substring(endPos, myPos.length);
    } else {
        let selection = editor.getSelection();
        let id = { major: 1, minor: 1 };             
        let text = data;
        let op = {
            identifier: id, 
            range: selection, 
            text: text, 
            forceMoveMarkers: true
        };
        
        editor.executeEdits("my-source", [op]);
    }
}

function namu_wrap_selection(prefix, suffix, placeholder) {
    const name = 'opennamu_edit_textarea';
    if(get_select_editor() === 'textarea' || window.editor === undefined || window.editor === null) {
        const textarea = document.getElementById(name);
        if(!textarea) return;
        textarea.focus();

        const startPos = textarea.selectionStart;
        const endPos = textarea.selectionEnd;
        const val = textarea.value;
        const selected = val.substring(startPos, endPos) || placeholder || '';
        const inserted = prefix + selected + suffix;

        textarea.value = val.substring(0, startPos) + inserted + val.substring(endPos);
        const cursorStart = startPos + prefix.length;
        const cursorEnd = cursorStart + selected.length;
        textarea.setSelectionRange(cursorStart, cursorEnd);
    } else {
        const selection = editor.getSelection();
        const selected = editor.getModel().getValueInRange(selection) || placeholder || '';
        const op = {
            identifier: { major: 1, minor: 1 },
            range: selection,
            text: prefix + selected + suffix,
            forceMoveMarkers: true
        };
        editor.executeEdits("namu-toolbar", [op]);
    }
}

// 아직 개편이 더 필요함
function do_paste_image() {
    const textarea = document.getElementById('opennamu_edit_textarea');
    textarea.addEventListener("paste", pasteListener);
    textarea.addEventListener("dragover", function(e) {
        e.preventDefault();
    });
    textarea.addEventListener("drop", pasteListener);
}

function pasteListener(e) {
    const clipboard_data = e.clipboardData || e.dataTransfer;
    if(clipboard_data && clipboard_data.items) {
        const items = clipboard_data.items;
        const formData = new FormData();

        let haveImageInClipboard = false;
        let file_name = '';
        let file;
        
        for(let i = 0; i < items.length; i++) {
            if(items[i].type.indexOf("image") !== -1) {
                file = items[i].getAsFile();
                
                haveImageInClipboard = true;
                e.preventDefault();
                
                break;
            }
        }

        if(!haveImageInClipboard) {
            return;
        }

        let lang_data = new FormData();
        lang_data.append('data', 'file_name empty save error');

        fetch('/api/v2/lang', {
            method : 'POST',
            body : lang_data,
        }).then(function(res) {
            return res.json();
        }).then(function(lang) {
            lang = lang["data"];

            const customName = prompt(lang['file_name']);
                
            if(!customName) {
                return alert(lang['empty']);
            }
            
            file_name = customName + ".png";
            
            const customFile = new File([file], file_name, { type: file.type });
            formData.append("f_data[]", customFile);

            fetch("/upload", {
                method : "POST",
                body : formData,
            }).then((res) => {
                if (res.ok) {
                    const url = res.url;
                    alert(lang['save'] + ' : [[file:' + file_name + ']]');

                    do_insert_data('[[file:' + file_name + ']]');
                } else {
                    return res.text().then(function(data) {
                        const body = new DOMParser().parseFromString(data, 'text/html');
                        const error = body.querySelector('.opennamu_main li');
                        alert(error ? error.textContent.trim() : data.trim() || lang['error']);
                    });
                }
            }).catch((err) => {
                console.error("[ERROR] PasteUpload Fail :", JSON.stringify(err), err);

                alert(lang['error']);
            });
        });
    }
}

function do_stop_exit() {
    window.onbeforeunload = function() {
        do_sync_monaco_and_textarea();

        let data = document.getElementById('opennamu_edit_textarea').value;
        let origin = document.getElementById('opennamu_edit_origin').value;
        if(data !== origin) {
            return '';
        }
    }
}

function do_stop_exit_release() {
    do_sync_monaco_and_textarea();
    
    window.onbeforeunload = function () {}
}

function opennamu_edit_turn_off_monaco() {
    let now_selected = get_select_editor();
    let editor_list = [
        ['opennamu_edit_textarea', 'none'], 
        ['opennamu_monaco_editor', 'none']
    ];

    if(now_selected === 'textarea') {
        editor_list[0][1] = 'block';
    } else if(now_selected === 'monaco') {
        editor_list[1][1] = 'block';
    } else {
    }

    for(let for_a = 0; for_a < editor_list.length; for_a++) {
        document.getElementById(editor_list[for_a][0]).style.display = editor_list[for_a][1];
    }

    if(now_selected === 'monaco' && window.editor !== undefined && window.editor !== null) {
        window.requestAnimationFrame(function() {
            window.editor.layout();
        });
    }
}

function do_monaco_to_textarea(set_value) {
    document.getElementById('opennamu_edit_textarea').value = set_value;
}

function do_textarea_to_monaco(set_value) {
    if(window.editor === undefined || window.editor === null) {
        return;
    }
    window.editor.setValue(set_value);
}

function get_select_editor() {
    let now_selected = document.getElementById("opennamu_select_editor").value;
    if(now_selected === 'default') {
        return 'textarea';
    } else if(now_selected === 'monaco') {
        return 'monaco';
    } else {
        return '';
    }
}

function get_select_editor_markup() {
    let now_selected = document.getElementById("opennamu_editor_markup").value;
    if(now_selected === 'namumark' || now_selected === 'namumark_beta') {
        return 'namumark';
    } else if(now_selected === 'markdown') {
        return 'markdown';
    } else {
        return 'plaintext';
    }
}

function do_sync_monaco_and_textarea(select = '') {
    let now_selected = get_select_editor();
    if(window.editor === undefined || window.editor === null) {
        return;
    }
    if(select === 'textarea_to' || now_selected === 'textarea') {
        let set_value = document.getElementById('opennamu_edit_textarea').value;
        do_textarea_to_monaco(set_value);
    } else if(now_selected === 'monaco') {
        let set_value = window.editor.getValue();
        do_monaco_to_textarea(set_value);
    } else {

    }
}

// https://github.com/microsoft/monaco-editor/issues/568
class PlaceholderContentWidget {
    static ID = 'opennamu.editor.widget.placeholderHint';

    constructor(placeholder, editor) {
        this.placeholder = placeholder;
        this.editor = editor;
        this.content_widget_visible = false;
        editor.onDidChangeModelContent(() => this.onDidChangeModelContent());
        this.onDidChangeModelContent();
    }

    onDidChangeModelContent() {
        if(this.editor.getValue() === '') {
            if(!this.content_widget_visible) {
                this.editor.addContentWidget(this);
                this.content_widget_visible = true;
            }
        } else if(this.content_widget_visible) {
            this.editor.removeContentWidget(this);
            this.content_widget_visible = false;
        }
    }

    getId() {
        return PlaceholderContentWidget.ID;
    }

    getDomNode() {
        if(!this.domNode) {
            this.domNode = document.createElement('div');
            this.domNode.style.width = 'max-content';
            this.domNode.textContent = this.placeholder;
            this.domNode.style.fontStyle = 'italic';
            this.editor.applyFontInfo(this.domNode);
        }

        return this.domNode;
    }

    getPosition() {
        return {
            position: { lineNumber: 1, column: 1 },
            preference: [monaco.editor.ContentWidgetPositionPreference.EXACT],
        };
    }

    dispose() {
        if(this.content_widget_visible) {
            this.editor.removeContentWidget(this);
            this.content_widget_visible = false;
        }
    }
}

function do_monaco_init(monaco_thema) {
    if(window.opennamu_monaco_ready === undefined || window.opennamu_monaco_ready === null) {
        console.error('Monaco ESM loader is not available.');
        return;
    }

    window.opennamu_monaco_ready.then(function(monaco) {
        monaco.languages.register({ id : "namumark" });
        monaco.languages.setMonarchTokensProvider("namumark", {
            tokenizer : {
                root : [
                    [/\[/, "namumark-color"],
                    [/\]/, "namumark-color"],
                    
                    [/\{/, "namumark-color"],
                    [/\}/, "namumark-color"],

                    [/'/, "namumark-color"],
                    [/-/, "namumark-color"],
                    [/~/, "namumark-color"],
                    [/=/, "namumark-color"],
                    [/_/, "namumark-color"],
                    [/\^/, "namumark-color"],
                    [/,/, "namumark-color"],

                    [/\\/, "namumark-color"],
                    [/\*/, "namumark-color"],
                ],
            },
        });

        let thema_set = [["namumark", "vs"], ["namumark-vs-dark", "vs-dark"]]
        for(let for_a = 0; for_a < thema_set.length; for_a++) {
            monaco.editor.defineTheme(thema_set[for_a][0], {
                base : thema_set[for_a][1],
                inherit : true,
                rules : [
                    { token : "namumark-color", foreground : "d94844" },
                ],
                colors : {},
            });
        }

        window.editor = monaco.editor.create(document.getElementById('opennamu_monaco_editor'), {
            value : document.getElementById('opennamu_edit_textarea').value,
            language : 'namumark',
            automaticLayout : true,
            wordWrap : true,
            theme : "namumark" + (monaco_thema === "" ? "" : "-" + monaco_thema)
        });

        if(typeof opennamu_monaco_custom === 'function') {
            opennamu_monaco_custom();
        }

        new PlaceholderContentWidget(document.getElementById('opennamu_edit_textarea').placeholder, window.editor);

        opennamu_do_sync_monaco_markup();
    }).catch(function(error) {
        console.error('Monaco ESM initialization failed:', error);
    });
}


function opennamu_do_editor_preview() {
    do_sync_monaco_and_textarea();

    const input = document.getElementById('opennamu_edit_textarea');
    const preview = document.getElementById('opennamu_preview_area');
    const doc_name = document.getElementById('opennamu_editor_doc_name');
    if(input === null || preview === null) {
        return;
    }

    const body = new URLSearchParams({
        name: doc_name === null ? 'test' : doc_name.value,
        data: input.value,
        option: '',
    });

    fetch('/api/render', {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: body,
    }).then(function(response) {
        if(!response.ok) {
            throw new Error('render failed: ' + response.status);
        }
        return response.json();
    }).then(function(result) {
        preview.innerHTML = result.data || '';
    }).catch(function(error) {
        console.error('Preview failed:', error);
        preview.textContent = 'Preview failed.';
    });
}

function opennamu_do_sync_monaco_markup() {
    if(window.editor === undefined || window.editor === null || window.monaco === undefined) {
        return;
    }
    let now_selected = get_select_editor_markup();
    monaco.editor.setModelLanguage(window.editor.getModel(), now_selected);
}

function opennamu_do_editor_temp_save() {
    do_sync_monaco_and_textarea();

    const input = document.querySelector('#opennamu_edit_textarea');
    if(input !== null) {
        localStorage.setItem("key", input.value);
    }
}

function opennamu_do_editor_temp_save_load() {
    const data = localStorage.getItem("key");
    if(data !== null) {
        const input = document.querySelector('#opennamu_edit_textarea');
        if(input !== null) {
            input.value = data;
        }
        
        do_sync_monaco_and_textarea('textarea_to');
    }
}

function opennamu_do_user_editor_insert() {
    let data = prompt();
    if(data !== null && data !== "") {
        let form_data = new FormData();
        form_data.append('data', data);

        fetch('/api/v2/user/setting/editor', {
            method : 'POST',
            body : form_data,
        }).then(function() {
            opennnamu_do_user_editor();
        });
    }
}

function opennamu_do_user_editor_delete() {
    let data = prompt();
    if(data !== null && data !== "") {
        let form_data = new FormData();
        form_data.append('data', data);

        fetch('/api/v2/user/setting/editor', {
            method : 'DELETE',
            body : form_data,
        }).then(function() {
            opennnamu_do_user_editor();
        });
    }
}

function opennnamu_do_user_editor() {
    fetch('/api/v2/user/setting/editor').then(function(res) {
        return res.json();
    }).then(function(data) {
        if(data["response"] === "ok") {
            let data_html = '';

            for(let for_a = 0; for_a < data["data"].length; for_a++) {
                data_html += '<a href="javascript:do_insert_data(\'' + opennamu_xss_filter(data["data"][for_a]) + '\');">(' + opennamu_xss_filter(data["data"][for_a]) + ')</a> ';
            }

            data_html += '<a href="javascript:opennamu_do_user_editor_insert();">(+)</a> ';
            data_html += '<a href="javascript:opennamu_do_user_editor_delete();">(-)</a>';
            data_html += '<hr class="main_hr">';

            document.getElementById("opennamu_editor_user_button").innerHTML = data_html;
        }
    });
}

/* =========================================================
   Namuwiki Visual WYSIWYG & Live Split Preview Engine
   ========================================================= */
let namu_editor_mode = null;
let namu_live_timer = null;

function namu_escape_html(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function namu_inline_to_html(line) {
    let out = namu_escape_html(line);
    // [br]
    out = out.replace(/\[br\]/gi, '<br data-namu-br="1">');
    // Color & size spans {{{#hex text}}} / {{{+1 text}}}
    out = out.replace(/\{\{\{(#[0-9a-fA-F]{3,6})\s+([^}]+)\}\}\}/g, '<span class="namu_vis_color" data-namu-color="$1" style="color:$1">$2</span>');
    out = out.replace(/\{\{\{([+-][1-5])\s+([^}]+)\}\}\}/g, '<span class="namu_vis_size" data-namu-size="$1">$2</span>');
    // Bold '''...'''
    out = out.replace(/'''(.+?)'''/g, '<b>$1</b>');
    // Italic ''...''
    out = out.replace(/''(.+?)''/g, '<i>$1</i>');
    // Strike --...-- and ~~...~~
    out = out.replace(/--(.+?)--/g, '<s>$1</s>');
    out = out.replace(/~~(.+?)~~/g, '<s>$1</s>');
    // Underline __...__
    out = out.replace(/__(.+?)__/g, '<u>$1</u>');
    // Categories [[분류:...]]
    out = out.replace(/\[\[분류:([^\]]+)\]\]/g, '<span class="namu_vis_cat" data-wiki-cat="$1">🏷️ 분류: $1</span>');
    // Images [[file:name]] or [[파일:name]]
    out = out.replace(/\[\[(?:file|파일):([^\]|]+)(?:\|[^\]]*)?\]\]/gi, function (_, fname) {
        const clean = fname.trim();
        return `<img class="namu_vis_img" data-wiki-file="${clean}" src="/image/${encodeURIComponent(clean)}" alt="${clean}">`;
    });
    // Wiki links [[target|label]] or [[target]]
    out = out.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '<a class="namu_vis_link" data-wiki-link="$1" href="javascript:void(0)">$2</a>');
    out = out.replace(/\[\[([^\]]+)\]\]/g, '<a class="namu_vis_link" data-wiki-link="$1" href="javascript:void(0)">$1</a>');
    // Footnotes [* text]
    out = out.replace(/\[\*\s*([^\]]+)\]/g, '<sup class="namu_vis_fn" data-fn="$1">[각주]</sup>');
    return out;
}

function namu_extract_cell_style(attrs) {
    let style = '';
    const bgMatch = attrs.match(/<(?:bgcolor|rowbgcolor|colbgcolor)=([^>]+)>/i) || attrs.match(/<(#[0-9a-fA-F]{3,6})>/);
    if (bgMatch) {
        style += `background:${bgMatch[1].trim()};`;
    }
    const colorMatch = attrs.match(/<(?:color|textcolor)=([^>]+)>/i);
    if (colorMatch) {
        style += `color:${colorMatch[1].trim()};`;
    }
    return style;
}

function namu_markup_to_html(markup) {
    if (!markup) return '<p><br></p>';
    const lines = markup.replace(/\r\n/g, '\n').split('\n');
    const html = [];
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];

        // Folding block {{{#!folding [title] ... }}}
        const foldMatch = line.match(/^\s*\{\{\{#!folding\s*(.*)$/);
        if (foldMatch) {
            const title = foldMatch[1].trim() || '[ 펼치기 · 접기 ]';
            const innerLines = [];
            let depth = 1;
            i++;
            while (i < lines.length && depth > 0) {
                if (lines[i].includes('{{{')) depth++;
                if (lines[i].trim() === '}}}') {
                    depth--;
                    if (depth === 0) break;
                }
                innerLines.push(lines[i]);
                i++;
            }
            html.push(`<details class="namu_vis_folding" open><summary>${namu_escape_html(title)}</summary><div class="namu_vis_fold_body">${namu_markup_to_html(innerLines.join('\n'))}</div></details>`);
            i++;
            continue;
        }

        // Wiki style block {{{#!wiki ... }}}
        const wikiMatch = line.match(/^\s*\{\{\{#!wiki\s*(.*)$/);
        if (wikiMatch) {
            const header = wikiMatch[1].trim();
            const innerLines = [];
            let depth = 1;
            i++;
            while (i < lines.length && depth > 0) {
                if (lines[i].includes('{{{')) depth++;
                if (lines[i].trim() === '}}}') {
                    depth--;
                    if (depth === 0) break;
                }
                innerLines.push(lines[i]);
                i++;
            }
            html.push(`<div class="namu_vis_wiki_box" data-wiki-header="${namu_escape_html(header)}">${namu_markup_to_html(innerLines.join('\n'))}</div>`);
            i++;
            continue;
        }

        // Code block {{{ ... }}}
        if (line.trim() === '{{{') {
            const codeLines = [];
            i++;
            while (i < lines.length && lines[i].trim() !== '}}}') {
                codeLines.push(namu_escape_html(lines[i]));
                i++;
            }
            html.push('<pre class="namu_vis_code">' + codeLines.join('\n') + '</pre>');
            i++;
            continue;
        }

        // TOC macro [목차] / [tableofcontents]
        if (/^\s*\[(?:목차|tableofcontents)\]\s*$/i.test(line)) {
            html.push(`<div class="namu_vis_macro" data-raw-macro="${namu_escape_html(line.trim())}" contenteditable="false">📑 목차 (자동 생성)</div>`);
            i++;
            continue;
        }

        // Include macro [include(...)]
        if (/^\s*\[include\([^\]]+\)\]\s*$/i.test(line)) {
            html.push(`<div class="namu_vis_macro" data-raw-macro="${namu_escape_html(line.trim())}" contenteditable="false">🧩 ${namu_escape_html(line.trim())}</div>`);
            i++;
            continue;
        }

        // Table || ... ||
        if (/^\s*\|\|/.test(line)) {
            const rows = [];
            while (i < lines.length && /^\s*\|\|/.test(lines[i])) {
                const rawCells = lines[i].trim().replace(/^\|\|/, '').replace(/\|\|$/, '').split('||');
                rows.push(rawCells);
                i++;
            }

            // Detect table-level attributes from first cell if present
            let tableStyle = '';
            if (rows[0] && rows[0][0]) {
                const firstAttrs = (rows[0][0].match(/^((?:\s*<[^>]+>)+)/) || ['', ''])[1];
                const tw = firstAttrs.match(/<tablewidth=([^>]+)>/i);
                if (tw) tableStyle += `width:${tw[1].trim()};`;
                const ta = firstAttrs.match(/<tablealign=([^>]+)>/i);
                if (ta) {
                    const align = ta[1].trim().toLowerCase();
                    if (align === 'right') tableStyle += 'float:right;margin:4px 0 12px 16px;';
                    else if (align === 'center') tableStyle += 'margin:12px auto;';
                }
                const tbc = firstAttrs.match(/<tablebordercolor=([^>]+)>/i);
                if (tbc) tableStyle += `border-color:${tbc[1].trim()};`;
            }

            let tHtml = `<table class="namu_vis_table"${tableStyle ? ` style="${tableStyle}"` : ''}><tbody>`;
            rows.forEach((cells) => {
                tHtml += '<tr>';
                cells.forEach((cell) => {
                    const attrMatch = cell.match(/^((?:\s*<[^>]+>)+)\s*([\s\S]*)$/);
                    const attrs = attrMatch ? attrMatch[1].trim() : '';
                    const content = attrMatch ? attrMatch[2].trim() : cell.trim();

                    let spanAttrs = '';
                    const colMatch = attrs.match(/<-(\d+)>/);
                    if (colMatch) spanAttrs += ` colspan="${colMatch[1]}"`;
                    const rowMatch = attrs.match(/<\|(\d+)>/);
                    if (rowMatch) spanAttrs += ` rowspan="${rowMatch[1]}"`;

                    let style = attrs ? namu_extract_cell_style(attrs) : '';
                    const wMatch = attrs.match(/<width=([^>]+)>/i);
                    if (wMatch) style += `width:${wMatch[1].trim()};`;

                    const attrData = attrs ? ` data-cell-attrs="${namu_escape_html(attrs)}"` : '';
                    const styleAttr = style ? ` style="${style}"` : '';
                    tHtml += `<td${spanAttrs}${attrData}${styleAttr}>${namu_inline_to_html(content) || '<br>'}</td>`;
                });
                tHtml += '</tr>';
            });
            tHtml += '</tbody></table>';
            html.push(tHtml);
            continue;
        }

        // Ordered list ( 1. item)
        if (/^\s*1\.\s+/.test(line)) {
            const items = [];
            while (i < lines.length && /^\s*1\.\s+/.test(lines[i])) {
                items.push('<li>' + namu_inline_to_html(lines[i].replace(/^\s*1\.\s+/, '')) + '</li>');
                i++;
            }
            html.push('<ol>' + items.join('') + '</ol>');
            continue;
        }

        // Unordered list ( * item)
        if (/^\s*\*\s+/.test(line)) {
            const items = [];
            while (i < lines.length && /^\s*\*\s+/.test(lines[i])) {
                items.push('<li>' + namu_inline_to_html(lines[i].replace(/^\s*\*\s+/, '')) + '</li>');
                i++;
            }
            html.push('<ul>' + items.join('') + '</ul>');
            continue;
        }

        // Horizontal rule ----
        if (/^-{4,}\s*$/.test(line)) {
            html.push('<hr>');
            i++;
            continue;
        }

        // Headings == ... ==, === ... ===, ==== ... ====
        const h4Match = line.match(/^====\s*(.+?)\s*====\s*$/);
        if (h4Match) {
            html.push('<h4>' + namu_inline_to_html(h4Match[1]) + '</h4>');
            i++;
            continue;
        }
        const h3Match = line.match(/^===\s*(.+?)\s*===\s*$/);
        if (h3Match) {
            html.push('<h3>' + namu_inline_to_html(h3Match[1]) + '</h3>');
            i++;
            continue;
        }
        const h2Match = line.match(/^==\s*(.+?)\s*==\s*$/);
        if (h2Match) {
            html.push('<h2>' + namu_inline_to_html(h2Match[1]) + '</h2>');
            i++;
            continue;
        }

        // Blockquote > ...
        if (/^>\s?/.test(line)) {
            html.push('<blockquote>' + namu_inline_to_html(line.replace(/^>\s?/, '')) + '</blockquote>');
            i++;
            continue;
        }

        if (line.trim() === '') {
            html.push('<p><br></p>');
        } else {
            html.push('<p>' + namu_inline_to_html(line) + '</p>');
        }
        i++;
    }

    return html.join('');
}

function namu_node_to_inline(node) {
    if (node.nodeType === Node.TEXT_NODE) {
        return node.textContent;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const tag = node.tagName.toUpperCase();
    if (tag === 'BR') return node.dataset.namuBr ? '[br]' : '';

    if (tag === 'IMG' && node.dataset.wikiFile) {
        return `[[file:${node.dataset.wikiFile}]]`;
    }
    if (tag === 'SPAN' && node.dataset.wikiCat) {
        return `[[분류:${node.dataset.wikiCat}]]`;
    }
    if (tag === 'SPAN' && node.dataset.namuColor) {
        return `{{{${node.dataset.namuColor} ${node.textContent}}}}`;
    }
    if (tag === 'SPAN' && node.dataset.namuSize) {
        return `{{{${node.dataset.namuSize} ${node.textContent}}}}`;
    }
    if (tag === 'A' && node.dataset.wikiLink) {
        const target = node.dataset.wikiLink;
        const label = node.textContent.trim();
        return target === label || !label ? `[[${target}]]` : `[[${target}|${label}]]`;
    }
    if (tag === 'SUP' && node.dataset.fn) {
        return `[* ${node.dataset.fn}]`;
    }

    let inner = '';
    node.childNodes.forEach((c) => { inner += namu_node_to_inline(c); });

    if (tag === 'B' || tag === 'STRONG') return inner ? `'''${inner}'''` : '';
    if (tag === 'I' || tag === 'EM') return inner ? `''${inner}''` : '';
    if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') return inner ? `--${inner}--` : '';
    if (tag === 'U') return inner ? `__${inner}__` : '';
    return inner;
}

function namu_html_to_markup(root) {
    if (!root) return '';
    const lines = [];

    root.childNodes.forEach((node) => {
        if (node.nodeType === Node.TEXT_NODE) {
            const txt = node.textContent.trim();
            if (txt) lines.push(txt);
            return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;

        if (node.dataset && node.dataset.rawMacro) {
            lines.push(node.dataset.rawMacro);
            return;
        }

        const tag = node.tagName.toUpperCase();
        if (tag === 'DETAILS' && node.classList.contains('namu_vis_folding')) {
            const sum = node.querySelector('summary');
            const body = node.querySelector('.namu_vis_fold_body');
            lines.push(`{{{#!folding ${sum ? sum.textContent.trim() : '[ 펼치기 · 접기 ]'}`);
            if (body) lines.push(namu_html_to_markup(body));
            lines.push('}}}');
        } else if (tag === 'DIV' && node.classList.contains('namu_vis_wiki_box')) {
            const header = node.dataset.wikiHeader || '';
            lines.push(`{{{#!wiki ${header}`.trim());
            lines.push(namu_html_to_markup(node));
            lines.push('}}}');
        } else if (tag === 'H2') {
            const txt = namu_node_to_inline(node).trim();
            if (txt) lines.push(`== ${txt} ==`);
        } else if (tag === 'H3') {
            const txt = namu_node_to_inline(node).trim();
            if (txt) lines.push(`=== ${txt} ===`);
        } else if (tag === 'H4') {
            const txt = namu_node_to_inline(node).trim();
            if (txt) lines.push(`==== ${txt} ====`);
        } else if (tag === 'HR') {
            lines.push('----');
        } else if (tag === 'BLOCKQUOTE') {
            const txt = namu_node_to_inline(node).trim();
            lines.push(`> ${txt}`);
        } else if (tag === 'PRE') {
            lines.push('{{{');
            lines.push(node.textContent.replace(/\n$/, ''));
            lines.push('}}}');
        } else if (tag === 'UL') {
            node.querySelectorAll(':scope > li').forEach((li) => {
                lines.push(` * ${namu_node_to_inline(li).trim()}`);
            });
        } else if (tag === 'OL') {
            node.querySelectorAll(':scope > li').forEach((li) => {
                lines.push(` 1. ${namu_node_to_inline(li).trim()}`);
            });
        } else if (tag === 'TABLE') {
            node.querySelectorAll('tr').forEach((tr) => {
                const cells = [];
                tr.querySelectorAll('th, td').forEach((cell) => {
                    const attrs = cell.dataset.cellAttrs ? cell.dataset.cellAttrs + ' ' : '';
                    cells.push(`${attrs}${namu_node_to_inline(cell).trim()}`);
                });
                if (cells.length) lines.push(`|| ${cells.join(' || ')} ||`);
            });
        } else {
            const txt = namu_node_to_inline(node);
            lines.push(txt);
        }
    });

    return lines.join('\n');
}

let namu_live_open = false;

function namu_sync_visual_to_textarea() {
    if (namu_editor_mode !== 'visual') return;
    const vis = document.getElementById('namu_visual_editor');
    const ta = document.getElementById('opennamu_edit_textarea');
    if (!vis || !ta) return;
    ta.value = namu_html_to_markup(vis);
    if (namu_live_open) {
        namu_trigger_live_preview();
    }
}

function namu_trigger_live_preview() {
    if (!namu_live_open) return;
    clearTimeout(namu_live_timer);
    namu_live_timer = setTimeout(function () {
        if (namu_editor_mode === 'raw') {
            do_sync_monaco_and_textarea();
        }
        const ta = document.getElementById('opennamu_edit_textarea');
        const preview = document.getElementById('namu_live_preview_content');
        const docName = document.getElementById('opennamu_editor_doc_name');
        if (!ta || !preview) return;

        const body = new URLSearchParams({
            name: docName ? docName.value : 'test',
            data: ta.value,
            option: '',
        });
        fetch('/api/render', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: body,
        }).then(r => r.json()).then(res => {
            preview.innerHTML = res.data || '<p style="opacity:0.5">미리보기 내용이 없습니다.</p>';
        }).catch(() => {});
    }, 250);
}

function namu_toggle_live_preview() {
    namu_live_open = !namu_live_open;
    const splitPane = document.getElementById('namu_live_preview_pane');
    const bodyEl = document.querySelector('.namu_editor_body');
    const btn = document.getElementById('namu_live_toggle_btn');

    if (btn) btn.classList.toggle('active', namu_live_open);
    if (splitPane) splitPane.style.display = namu_live_open ? 'block' : 'none';
    if (bodyEl) bodyEl.classList.toggle('namu_split_active', namu_live_open);

    if (namu_live_open) {
        namu_sync_visual_to_textarea();
        namu_trigger_live_preview();
    }
}

function namu_set_mode(mode) {
    if (namu_editor_mode === mode) return;
    const vis = document.getElementById('namu_visual_editor');
    const ta = document.getElementById('opennamu_edit_textarea');
    const monacoEl = document.getElementById('opennamu_monaco_editor');
    if (!vis || !ta) return;

    // Sync out from previous mode
    if (namu_editor_mode === 'visual') {
        ta.value = namu_html_to_markup(vis);
    } else if (namu_editor_mode === 'raw') {
        do_sync_monaco_and_textarea();
    }

    namu_editor_mode = mode;

    // Update tab active styles (only mode tabs with data-mode)
    document.querySelectorAll('.namu_mode_tab[data-mode]').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.mode === mode);
    });

    if (mode === 'visual') {
        vis.innerHTML = namu_markup_to_html(ta.value);
        vis.style.display = 'block';
        ta.style.display = 'none';
        if (monacoEl) monacoEl.style.display = 'none';
    } else {
        vis.style.display = 'none';
        if (get_select_editor() === 'monaco' && monacoEl) {
            monacoEl.style.display = 'block';
            ta.style.display = 'none';
            do_textarea_to_monaco(ta.value);
        } else {
            ta.style.display = 'block';
            if (monacoEl) monacoEl.style.display = 'none';
        }
    }

    if (namu_live_open) {
        namu_trigger_live_preview();
    }
}

function namu_toolbar_action(action) {
    if (namu_editor_mode === 'visual') {
        const vis = document.getElementById('namu_visual_editor');
        if (!vis) return;
        vis.focus();

        if (action === 'bold') document.execCommand('bold');
        else if (action === 'italic') document.execCommand('italic');
        else if (action === 'strike') document.execCommand('strikeThrough');
        else if (action === 'underline') document.execCommand('underline');
        else if (action === 'h2') document.execCommand('formatBlock', false, 'H2');
        else if (action === 'h3') document.execCommand('formatBlock', false, 'H3');
        else if (action === 'p') document.execCommand('formatBlock', false, 'P');
        else if (action === 'ul') document.execCommand('insertUnorderedList');
        else if (action === 'quote') document.execCommand('formatBlock', false, 'BLOCKQUOTE');
        else if (action === 'hr') document.execCommand('insertHorizontalRule');
        else if (action === 'link') {
            const doc = prompt('연결할 문서 이름을 입력하세요 (예: 서울)');
            if (!doc) return;
            const sel = window.getSelection().toString().trim() || doc;
            document.execCommand('insertHTML', false, `<a class="namu_vis_link" data-wiki-link="${namu_escape_html(doc)}" href="javascript:void(0)">${namu_escape_html(sel)}</a>`);
        } else if (action === 'footnote') {
            const fn = prompt('각주 내용을 입력하세요');
            if (!fn) return;
            document.execCommand('insertHTML', false, `<sup class="namu_vis_fn" data-fn="${namu_escape_html(fn)}">[각주]</sup>`);
        } else if (action === 'table') {
            const size = prompt('표 크기를 입력하세요 (행x열, 예: 3x2)', '3x2');
            if (!size) return;
            const parts = size.toLowerCase().split('x');
            const rows = Math.max(1, Math.min(12, parseInt(parts[0], 10) || 3));
            const cols = Math.max(1, Math.min(8, parseInt(parts[1], 10) || 2));
            let html = '<table class="namu_vis_table"><tbody>';
            for (let r = 0; r < rows; r++) {
                html += '<tr>';
                for (let c = 0; c < cols; c++) {
                    html += r === 0 ? `<th>제목 ${c + 1}</th>` : `<td>내용</td>`;
                }
                html += '</tr>';
            }
            html += '</tbody></table><p><br></p>';
            document.execCommand('insertHTML', false, html);
        } else if (action === 'code') {
            document.execCommand('insertHTML', false, '<pre class="namu_vis_code">코드를 입력하세요</pre><p><br></p>');
        } else if (action === 'clear_format') {
            document.execCommand('removeFormat');
            document.execCommand('unlink');
        } else if (action === 'delete_block') {
            namu_delete_current_block();
        }
        namu_sync_visual_to_textarea();
        namu_update_context_bar();
        return;
    }

    // Split / RAW mode fallback
    if (action === 'bold') namu_wrap_selection("'''", "'''", '굵은 글씨');
    else if (action === 'italic') namu_wrap_selection("''", "''", '기울인 글씨');
    else if (action === 'strike') namu_wrap_selection('--', '--', '취소선');
    else if (action === 'underline') namu_wrap_selection('__', '__', '밑줄');
    else if (action === 'h2') namu_wrap_selection('== ', ' ==\n', '문단 제목');
    else if (action === 'h3') namu_wrap_selection('=== ', ' ===\n', '하위 문단');
    else if (action === 'p') namu_wrap_selection('', '\n', '');
    else if (action === 'ul') namu_wrap_selection(' * ', '\n', '목록 항목');
    else if (action === 'quote') namu_wrap_selection('> ', '\n', '인용 내용');
    else if (action === 'hr') do_insert_data('\n----\n');
    else if (action === 'link') {
        const doc = prompt('연결할 문서 이름을 입력하세요 (예: 서울)');
        if (doc) namu_wrap_selection(`[[${doc}|`, ']]', doc);
    } else if (action === 'footnote') {
        const fn = prompt('각주 내용을 입력하세요');
        if (fn) do_insert_data(`[* ${fn}]`);
    } else if (action === 'table') {
        do_insert_data('||<tablebordercolor=#00a495> 제목1 || 제목2 ||\n|| 내용1 || 내용2 ||\n');
    } else if (action === 'code') {
        namu_wrap_selection('{{{\n', '\n}}}\n', '코드');
    } else if (action === 'delete_block') {
        const ta = document.getElementById('opennamu_edit_textarea');
        if (ta && ta.selectionStart !== ta.selectionEnd) {
            const val = ta.value;
            ta.value = val.slice(0, ta.selectionStart) + val.slice(ta.selectionEnd);
        }
    }
    namu_trigger_live_preview();
}

let namu_active_img = null;

function namu_get_cursor_block() {
    const vis = document.getElementById('namu_visual_editor');
    if (!vis) return null;
    if (namu_active_img && vis.contains(namu_active_img)) return namu_active_img;

    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return null;
    let node = sel.anchorNode;
    while (node && node !== vis) {
        if (node.nodeType === Node.ELEMENT_NODE) {
            const tag = node.tagName.toUpperCase();
            if (tag === 'TABLE' || tag === 'PRE' || tag === 'BLOCKQUOTE' || tag === 'UL' || tag === 'OL' || tag === 'HR' || tag === 'IMG') {
                return node;
            }
        }
        node = node.parentNode;
    }
    return null;
}

function namu_get_cursor_cell() {
    const vis = document.getElementById('namu_visual_editor');
    const sel = window.getSelection();
    if (!vis || !sel || !sel.rangeCount) return null;
    let node = sel.anchorNode;
    while (node && node !== vis) {
        if (node.nodeType === Node.ELEMENT_NODE && (node.tagName === 'TD' || node.tagName === 'TH')) {
            return node;
        }
        node = node.parentNode;
    }
    return null;
}

function namu_delete_current_block() {
    const vis = document.getElementById('namu_visual_editor');
    if (!vis) return;
    const block = namu_get_cursor_block();
    if (block) {
        block.remove();
        namu_active_img = null;
        if (!vis.innerHTML.trim()) vis.innerHTML = '<p><br></p>';
        namu_sync_visual_to_textarea();
        namu_update_context_bar();
        return;
    }
    // Fallback: delete current line/paragraph
    const sel = window.getSelection();
    if (sel && sel.rangeCount) {
        let node = sel.anchorNode;
        while (node && node.parentNode !== vis) {
            node = node.parentNode;
        }
        if (node && node.parentNode === vis) {
            node.remove();
            if (!vis.innerHTML.trim()) vis.innerHTML = '<p><br></p>';
            namu_sync_visual_to_textarea();
            namu_update_context_bar();
        }
    }
}

function namu_table_op(op) {
    const cell = namu_get_cursor_cell();
    const table = cell ? cell.closest('table') : namu_get_cursor_block();
    if (!table || table.tagName !== 'TABLE') return;

    if (op === 'delete_table') {
        table.remove();
    } else if (op === 'add_row') {
        const refRow = cell ? cell.parentElement : table.rows[table.rows.length - 1];
        const colCount = refRow ? refRow.cells.length : 2;
        const newRow = table.tBodies[0].insertRow(refRow ? refRow.rowIndex + 1 : -1);
        for (let i = 0; i < colCount; i++) {
            const td = newRow.insertCell();
            td.textContent = '내용';
        }
    } else if (op === 'del_row') {
        const refRow = cell ? cell.parentElement : table.rows[table.rows.length - 1];
        if (table.rows.length <= 1) {
            table.remove();
        } else if (refRow) {
            refRow.remove();
        }
    } else if (op === 'add_col') {
        const colIdx = cell ? cell.cellIndex + 1 : (table.rows[0] ? table.rows[0].cells.length : 0);
        Array.from(table.rows).forEach((row, rIdx) => {
            const el = document.createElement(rIdx === 0 ? 'th' : 'td');
            el.textContent = rIdx === 0 ? '제목' : '내용';
            if (colIdx < row.cells.length) row.insertBefore(el, row.cells[colIdx]);
            else row.appendChild(el);
        });
    } else if (op === 'del_col') {
        const colIdx = cell ? cell.cellIndex : 0;
        const colCount = table.rows[0] ? table.rows[0].cells.length : 0;
        if (colCount <= 1) {
            table.remove();
        } else {
            Array.from(table.rows).forEach((row) => {
                if (row.cells[colIdx]) row.cells[colIdx].remove();
            });
        }
    }

    namu_sync_visual_to_textarea();
    namu_update_context_bar();
}

function namu_update_context_bar() {
    const bar = document.getElementById('namu_vis_context_bar');
    if (!bar) return;
    if (namu_editor_mode !== 'visual') {
        bar.style.display = 'none';
        return;
    }

    const block = namu_get_cursor_block();
    if (!block) {
        bar.style.display = 'none';
        return;
    }

    const tag = block.tagName.toUpperCase();
    if (tag === 'TABLE') {
        bar.innerHTML = `
            <span class="namu_ctx_label">📊 표 편집</span>
            <button type="button" class="namu_tool_btn" onclick="namu_table_op('add_row');">+행 추가</button>
            <button type="button" class="namu_tool_btn" onclick="namu_table_op('del_row');">-행 삭제</button>
            <button type="button" class="namu_tool_btn" onclick="namu_table_op('add_col');">+열 추가</button>
            <button type="button" class="namu_tool_btn" onclick="namu_table_op('del_col');">-열 삭제</button>
            <button type="button" class="namu_tool_btn namu_tool_danger" onclick="namu_table_op('delete_table');">🗑️ 표 삭제</button>
        `;
        bar.style.display = 'flex';
    } else if (tag === 'IMG') {
        bar.innerHTML = `
            <span class="namu_ctx_label">🖼️ 이미지 (${namu_escape_html(block.dataset.wikiFile || '')})</span>
            <button type="button" class="namu_tool_btn namu_tool_danger" onclick="namu_delete_current_block();">🗑️ 이미지 삭제</button>
        `;
        bar.style.display = 'flex';
    } else if (tag === 'PRE' || tag === 'BLOCKQUOTE' || tag === 'UL' || tag === 'OL') {
        const labelMap = { PRE: '💻 코드 블록', BLOCKQUOTE: '❝ 인용구', UL: '• 목록', OL: '• 목록' };
        bar.innerHTML = `
            <span class="namu_ctx_label">${labelMap[tag] || '블록'}</span>
            <button type="button" class="namu_tool_btn namu_tool_danger" onclick="namu_delete_current_block();">🗑️ 삭제</button>
        `;
        bar.style.display = 'flex';
    } else {
        bar.style.display = 'none';
    }
}

function namu_trigger_image_upload() {
    const input = document.getElementById('namu_image_file_input');
    if (input) {
        input.value = '';
        input.click();
    }
}

function namu_handle_image_file(file) {
    if (!file) return;
    const defaultName = file.name.replace(/\.[^/.]+$/, '') || 'image_' + Date.now();
    const customName = prompt('위키에 저장할 이미지 이름 (확장자 제외):', defaultName);
    if (!customName) return;

    const extMatch = file.name.match(/\.([a-zA-Z0-9]+)$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'png';
    const fileName = customName.includes('.') ? customName : `${customName}.${ext}`;

    const customFile = new File([file], fileName, { type: file.type || 'image/png' });
    const formData = new FormData();
    formData.append('f_data[]', customFile);

    fetch('/upload', {
        method: 'POST',
        body: formData,
    }).then((res) => {
        if (!res.ok) {
            return res.text().then((txt) => { throw new Error(txt || '업로드 실패'); });
        }
        if (namu_editor_mode === 'visual') {
            const vis = document.getElementById('namu_visual_editor');
            if (vis) {
                vis.focus();
                document.execCommand(
                    'insertHTML',
                    false,
                    `<img class="namu_vis_img" data-wiki-file="${namu_escape_html(fileName)}" src="/image/${encodeURIComponent(fileName)}" alt="${namu_escape_html(fileName)}"><p><br></p>`
                );
                namu_sync_visual_to_textarea();
            }
        } else {
            do_insert_data(`[[file:${fileName}]]`);
            namu_trigger_live_preview();
        }
    }).catch((err) => {
        alert('이미지 업로드에 실패했습니다. (로그인/권한 확인 필요)');
        console.error('Upload error:', err);
    });
}

function namu_init_visual_editor() {
    const vis = document.getElementById('namu_visual_editor');
    const ta = document.getElementById('opennamu_edit_textarea');
    const imgInput = document.getElementById('namu_image_file_input');
    if (!vis || !ta) return;

    let isComposing = false;
    vis.addEventListener('compositionstart', function () {
        isComposing = true;
    });
    vis.addEventListener('compositionend', function () {
        isComposing = false;
        namu_sync_visual_to_textarea();
    });

    vis.addEventListener('keydown', function (e) {
        if (!e.ctrlKey && !e.metaKey && !e.altKey) {
            e.stopPropagation();
        }
    });

    vis.addEventListener('input', function () {
        if (!isComposing) {
            namu_sync_visual_to_textarea();
        }
    });

    vis.addEventListener('click', function (e) {
        if (e.target && e.target.tagName === 'IMG') {
            namu_active_img = e.target;
            vis.querySelectorAll('img.namu_vis_img_selected').forEach(el => el.classList.remove('namu_vis_img_selected'));
            e.target.classList.add('namu_vis_img_selected');
        } else {
            namu_active_img = null;
            vis.querySelectorAll('img.namu_vis_img_selected').forEach(el => el.classList.remove('namu_vis_img_selected'));
        }
        namu_update_context_bar();
    });

    vis.addEventListener('keyup', function (e) {
        if (!isComposing && !e.isComposing) namu_update_context_bar();
    });
    vis.addEventListener('mouseup', namu_update_context_bar);

    if (imgInput) {
        imgInput.addEventListener('change', function () {
            if (imgInput.files && imgInput.files[0]) {
                namu_handle_image_file(imgInput.files[0]);
            }
        });
    }

    ta.addEventListener('input', function () {
        namu_trigger_live_preview();
    });

    const form = ta.closest('form');
    if (form) {
        form.addEventListener('submit', function () {
            namu_sync_visual_to_textarea();
        });
    }

    // Start in intuitive Visual WYSIWYG mode by default
    namu_set_mode('visual');
}


