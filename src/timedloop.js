export function tmlp(func){
    function ll(){
        func();
        setTimeout(ll, 4);
    }
    ll();
}