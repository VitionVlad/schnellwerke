export async function checkurl(path) {
    if(localStorage.getItem(path) !== null){
        return true;
    }
    const str = await fetch(path).then( r => r.ok);
    return str;
}

export async function openfs(path){
    var lstor = localStorage.getItem(path);
    if(lstor !== null){
        let strb = Uint8Array.from(Array.from(lstor).map(letter => letter.charCodeAt(0)));
        return strb;
    }
    const str = await fetch(path).then( r => r.bytes());
    return str;
}

export function set_val(str, val){
    localStorage.setItem(str, val);
}