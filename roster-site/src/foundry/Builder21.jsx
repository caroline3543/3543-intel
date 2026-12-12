import {useLayoutEffect,useRef} from 'react'
import {mountBuilder} from './builder21.js'
import styles from './builder21.css?inline'

export function Builder21(props){
 const host=useRef(null),refresh=useRef(null)
 useLayoutEffect(()=>{
  if(!refresh.current)refresh.current=mountBuilder(host.current,props,styles)
  else refresh.current(props)
 })
 return <div ref={host}/>
}
